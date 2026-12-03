import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { mock, test } from 'node:test';
import { Pool } from 'pg';
import {
  IssueAuthTokenUseCase,
  ResendSignUpOtpUseCase,
  SignUpUseCase,
  VerifyOtpUseCase,
} from '../src/application-business-rules/usecases/auth.usecases.js';
import {
  hashPassword,
  verifyPassword,
} from '../src/enterprise-business-rules/entities/user.entity.js';
import { MemoryUserRepository } from '../src/frameworks-and-drivers/memory/user.repository.memory.js';
import { PostgresUserRepository } from '../src/frameworks-and-drivers/postgres/user.repository.pg.js';
import { JwtTokenService } from '../src/frameworks-and-drivers/security/jwt-token.service.js';
import { startLocalDevServer } from '../src/frameworks-and-drivers/http/local-dev-server.js';
import { startTestSmtpServer } from './helpers/smtp-server.js';

const credentials = { email: 'listener@example.test', username: 'Listener', password: 'music123' };

function setup() {
  const repo = new MemoryUserRepository();
  const sent: { email: string; code: string }[] = [];
  const sender = {
    sendOtp: mock.fn(async (email: string, code: string) => {
      sent.push({ email, code });
    }),
  };
  const tokens = new JwtTokenService('signup-test-secret');
  return {
    repo,
    sent,
    sender,
    tokens,
    signup: new SignUpUseCase(repo, sender),
    resend: new ResendSignUpOtpUseCase(repo, sender),
    verify: new VerifyOtpUseCase(repo, tokens),
  };
}

test('sign-up normalizes email and sends six digits without activating the account', async () => {
  const { repo, sent, signup } = setup();
  const response = await signup.execute({ ...credentials, email: ' Listener@Example.Test ' });
  const user = await repo.findByEmail(credentials.email);
  assert.ok(user);
  assert.equal(user.email, credentials.email);
  assert.equal(user.isVerified, false);
  assert.equal(sent[0].email, credentials.email);
  assert.match(sent[0].code, /^\d{6}$/);
  assert.equal((await repo.getOtp(credentials.email))?.code, sent[0].code);
  assert.equal('code' in response, false);
  assert.notEqual(user.passwordHash, credentials.password);
  assert.equal(verifyPassword(credentials.password, user.passwordHash), true);
});

test('invalid input does not create users or send email', async () => {
  const { repo, sender, signup } = setup();
  await assert.rejects(signup.execute({ ...credentials, email: 'invalid' }), {
    code: 'INVALID_REQUEST',
  });
  await assert.rejects(signup.execute({ ...credentials, password: '123' }), {
    code: 'INVALID_REQUEST',
  });
  assert.equal(await repo.findByEmail(credentials.email), null);
  assert.equal(sender.sendOtp.mock.callCount(), 0);
});

test('verification activates the account, issues usable tokens and consumes the OTP', async () => {
  const { repo, sent, signup, verify, tokens } = setup();
  await signup.execute(credentials);
  const login = new IssueAuthTokenUseCase(repo, tokens);
  await assert.rejects(login.execute({ grant_type: 'password', ...credentials }), {
    code: 'AUTH_ERROR',
  });
  const session = await verify.execute({ email: credentials.email, otp_code: sent[0].code });
  assert.equal((await repo.findByEmail(credentials.email))?.isVerified, true);
  assert.equal(tokens.verifyAccessToken(session.access_token).userId, session.user.id);
  assert.equal(tokens.verifyRefreshToken(session.refresh_token).userId, session.user.id);
  assert.throws(() => tokens.verifyAccessToken(session.refresh_token), { code: 'TOKEN_EXPIRED' });
  assert.equal(await repo.getOtp(credentials.email), null);
  await assert.rejects(verify.execute({ email: credentials.email, otp_code: sent[0].code }), {
    code: 'INVALID_OTP',
  });
  assert.equal(
    (await login.execute({ grant_type: 'password', ...credentials })).user.id,
    session.user.id,
  );
});

test('duplicate sign-ups preserve the original user and password', async () => {
  const { repo, sent, signup, verify } = setup();
  await signup.execute(credentials);
  const original = await repo.findByEmail(credentials.email);
  await assert.rejects(signup.execute({ ...credentials, password: 'another-password' }), {
    code: 'ACCOUNT_UNVERIFIED',
  });
  assert.deepEqual(await repo.findByEmail(credentials.email), original);
  await verify.execute({ email: credentials.email, otp_code: sent[0].code });
  await assert.rejects(signup.execute(credentials), { code: 'EMAIL_ALREADY_EXISTS' });
  assert.equal(sent.length, 1);
});

test('incorrect codes are limited to five attempts', async () => {
  const { repo, sent, signup, verify } = setup();
  await signup.execute(credentials);
  await assert.rejects(verify.execute({ email: credentials.email, otp_code: '123' }), /6-digit/);
  const wrongCode = sent[0].code === '000000' ? '000001' : '000000';
  for (let attempt = 0; attempt < 5; attempt++) {
    await assert.rejects(verify.execute({ email: credentials.email, otp_code: wrongCode }), {
      code: 'INVALID_OTP',
    });
  }
  await assert.rejects(
    verify.execute({ email: credentials.email, otp_code: sent[0].code }),
    /Too many attempts/,
  );
  assert.equal((await repo.findByEmail(credentials.email))?.isVerified, false);
});

test('expired OTPs fail and resending replaces the old code after the cooldown', async () => {
  const { repo, sent, signup, resend, verify } = setup();
  await signup.execute(credentials);
  await assert.rejects(resend.execute({ email: credentials.email }), { code: 'OTP_RATE_LIMITED' });
  const otp = (await repo.getOtp(credentials.email))!;
  await repo.saveOtp({ ...otp, expiresAtMs: Date.now() - 1 });
  await assert.rejects(verify.execute({ email: credentials.email, otp_code: otp.code }), /expired/);
  await resend.execute({ email: credentials.email });
  assert.equal(sent.length, 2);
  assert.notEqual(sent[1].code, sent[0].code);
  await assert.rejects(verify.execute({ email: credentials.email, otp_code: sent[0].code }), {
    code: 'INVALID_OTP',
  });
  const session = await verify.execute({ email: credentials.email, otp_code: sent[1].code });
  assert.equal(session.user.email, credentials.email);
});

test('mail failures do not leave a usable OTP and can be retried by resending', async () => {
  const { repo, sender, signup, resend } = setup();
  sender.sendOtp.mock.mockImplementationOnce(async () => {
    throw new Error('SMTP unavailable');
  });
  await assert.rejects(signup.execute(credentials), { code: 'EMAIL_DELIVERY_FAILED' });
  assert.equal(await repo.getOtp(credentials.email), null);
  assert.equal((await repo.findByEmail(credentials.email))?.isVerified, false);
  await resend.execute({ email: credentials.email });
  assert.ok(await repo.getOtp(credentials.email));
});

test('concurrent requests cannot activate the same OTP twice', async () => {
  const { sent, signup, verify } = setup();
  await signup.execute(credentials);
  const input = { email: credentials.email, otp_code: sent[0].code };
  const results = await Promise.allSettled([verify.execute(input), verify.execute(input)]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
});

test('password hashes use separate salts and support existing SHA-256 accounts', () => {
  const first = hashPassword(credentials.password);
  const second = hashPassword(credentials.password);
  assert.notEqual(first, second);
  assert.equal(verifyPassword('wrong-password', first), false);
  const legacy = crypto.createHash('sha256').update(credentials.password).digest('hex');
  assert.equal(verifyPassword(credentials.password, legacy), true);
});

test('failed attempts cannot replace a newer OTP or exceed the attempt limit', async () => {
  const { repo, sent, signup } = setup();
  await signup.execute(credentials);
  const oldCode = sent[0].code;
  const newCode = oldCode === '123456' ? '654321' : '123456';
  await repo.saveOtp({ email: credentials.email, code: newCode, expiresAtMs: Date.now() + 60_000 });
  await repo.recordFailedOtpAttempt(credentials.email, oldCode);
  assert.equal((await repo.getOtp(credentials.email))?.failedAttempts ?? 0, 0);
  await Promise.all(
    Array.from({ length: 10 }, () => repo.recordFailedOtpAttempt(credentials.email, newCode)),
  );
  assert.equal((await repo.getOtp(credentials.email))?.failedAttempts, 5);
  assert.equal(await repo.consumeOtp(credentials.email, newCode, Date.now()), false);
});

test('HTTP sign-up delivers mail over SMTP and verifies into an authenticated session', async (t) => {
  const smtp = await startTestSmtpServer();
  const environment = {
    PORT: '0',
    JWT_SECRET: 'http-signup-test-secret',
    ALLOW_DEV_GUEST_AUTH: 'false',
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
    DYNAMODB_TABLE_NAME: '',
    MUSIC_PROVIDER: 'none',
    YOUTUBE_API_KEY: '',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(smtp.port),
    SMTP_SECURE: 'false',
    SMTP_USER: '',
    SMTP_PASS: '',
    SMTP_FROM: 'ChillTogether <no-reply@chilltogether.test>',
  };
  const previous = Object.fromEntries(
    Object.keys(environment).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, environment);
  const server = startLocalDevServer();
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await smtp.close();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const email = `http-${crypto.randomUUID()}@example.test`;
  const post = async (path: string, body: unknown) => {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const signup = await post('/api/v1/auth/signup', { ...credentials, email });
  assert.equal(signup.status, 201);
  assert.match(smtp.messages[0], /Subject: Your ChillTogether verification code/);
  assert.ok(smtp.messages[0].includes(email));
  const code = smtp.messages[0].match(/verification code is (\d{6})/)![1];
  assert.equal((await post('/api/v1/auth/resend-otp', { email })).status, 429);
  const startedAt = performance.now();
  const verified = await post('/api/v1/auth/verify-otp', { email, otp_code: code });
  assert.equal(verified.status, 200);
  t.diagnostic(`Verification request: ${Math.round(performance.now() - startedAt)} ms`);
  const media = await fetch(base + '/api/v1/media', {
    headers: { Authorization: `Bearer ${verified.body.access_token}` },
  });
  assert.equal(media.status, 200);
  assert.equal((await post('/api/v1/auth/verify-otp', { email, otp_code: code })).status, 400);
  const duplicate = await post('/api/v1/auth/signup', { ...credentials, email });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'EMAIL_ALREADY_EXISTS');
});

test(
  'PostgreSQL persists users and consumes OTPs atomically',
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    t.after(() => pool.end());
    const repo = new PostgresUserRepository(pool);
    const user = {
      id: crypto.randomUUID(),
      username: 'Listener',
      email: `${crypto.randomUUID()}@example.test`,
      passwordHash: hashPassword(credentials.password),
      isVerified: false,
      avatarUrl: null,
    };
    await repo.saveUser(user);
    const other = new PostgresUserRepository(pool);
    assert.deepEqual(await other.findByEmail(user.email), user);
    await assert.rejects(other.saveUser({ ...user, id: crypto.randomUUID() }), {
      code: 'EMAIL_ALREADY_EXISTS',
    });
    await repo.saveOtp({ email: user.email, code: '123456', expiresAtMs: Date.now() + 60_000 });
    await Promise.all([
      repo.recordFailedOtpAttempt(user.email, '123456'),
      other.recordFailedOtpAttempt(user.email, '123456'),
    ]);
    assert.equal((await other.getOtp(user.email))?.failedAttempts, 2);
    await other.recordFailedOtpAttempt(user.email, '000000');
    assert.equal((await repo.getOtp(user.email))?.code, '123456');
    const consumed = await Promise.all([
      repo.consumeOtp(user.email, '123456', Date.now()),
      other.consumeOtp(user.email, '123456', Date.now()),
    ]);
    assert.equal(consumed.filter(Boolean).length, 1);
    assert.equal(await other.getOtp(user.email), null);
  },
);
