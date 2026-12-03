import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { mock, test } from "node:test";
import { LoginWithPasswordInteractor } from "../src/application-business-rules/interactors/login-with-password.interactor";
import { ApiClient } from "../src/frameworks-and-drivers/network/api-client";
import { ApiAuthRepository } from "../src/frameworks-and-drivers/repositories/api/auth.repository.api";
import { MockAuthRepository } from "../src/frameworks-and-drivers/repositories/mock/auth.repository.mock";
import {
  AuthSessionStore,
  type AuthStorage,
} from "../src/frameworks-and-drivers/repositories/local/auth-session.store";

function memoryStorage(): AuthStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    async getItemAsync(key) {
      return values.get(key) ?? null;
    },
    async setItemAsync(key, value) {
      values.set(key, value);
    },
    async deleteItemAsync(key) {
      values.delete(key);
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const dto = {
  access_token: "access-one",
  refresh_token: "refresh-one",
  expires_in: 3600,
  user: { id: "listener-1", email: "listener@example.test", username: "Listener" },
};
const expired = () =>
  Response.json({ error: { code: "TOKEN_EXPIRED", message: "Session expired." } }, { status: 401 });

test("login validates input, normalizes email and preserves password spaces", async (t) => {
  const calls: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    calls.push(JSON.parse(String(init?.body)));
    return Response.json(dto);
  });
  const repo = new ApiAuthRepository(new ApiClient("http://test"), memoryStorage());
  const login = new LoginWithPasswordInteractor(repo);
  await assert.rejects(login.execute({ email: "invalid", password: "password" }), /valid email/);
  await assert.rejects(
    login.execute({ email: dto.user.email, password: "" }),
    /Enter your password/,
  );
  assert.equal(calls.length, 0);
  const session = await login.execute({ email: " Listener@Example.Test ", password: " password " });
  assert.equal(session.user.email, dto.user.email);
  assert.deepEqual(calls, [
    { grant_type: "password", email: dto.user.email, password: " password " },
  ]);
});

test("reopening restores the user and sends the saved access token without logging in again", async (t) => {
  const storage = memoryStorage();
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(dto));
  await new ApiAuthRepository(new ApiClient("http://test"), storage).loginWithPassword(
    dto.user.email,
    "music123",
  );
  const api = new ApiClient("http://test");
  const repo = new ApiAuthRepository(api, storage);
  assert.equal((await repo.restoreSession())?.user.username, "Listener");
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementation(async (_url, init) => {
    assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer access-one");
    return Response.json({ songs: [] });
  });
  await api.request("/api/v1/media");
});

test("an expired saved access token is refreshed before restoring the account", async (t) => {
  const storage = memoryStorage();
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ...dto, expires_in: -1 }),
  );
  await new ApiAuthRepository(new ApiClient("http://test"), storage).loginWithPassword(
    dto.user.email,
    "music123",
  );
  fetch.mock.mockImplementation(async (_url, init) => {
    assert.deepEqual(JSON.parse(String(init?.body)), {
      grant_type: "refresh_token",
      refresh_token: dto.refresh_token,
    });
    return Response.json({ ...dto, access_token: "access-two" });
  });
  const restored = await new ApiAuthRepository(
    new ApiClient("http://test"),
    storage,
  ).restoreSession();
  assert.equal(restored?.accessToken, "access-two");
});

test("concurrent expired requests share one refresh and retry with the new token", async (t) => {
  const refreshStarted = deferred<void>();
  const refreshReply = deferred<Response>();
  let refreshCalls = 0;
  let successfulRequests = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).endsWith("/auth/token")) {
      if (JSON.parse(String(init?.body)).grant_type === "password") return Response.json(dto);
      refreshCalls++;
      refreshStarted.resolve();
      return refreshReply.promise;
    }
    if ((init?.headers as Record<string, string>).Authorization === "Bearer access-two") {
      successfulRequests++;
      return Response.json({ ok: true });
    }
    return expired();
  });
  const api = new ApiClient("http://test");
  const repo = new ApiAuthRepository(api, memoryStorage());
  await repo.loginWithPassword(dto.user.email, "music123");
  const requests = Promise.all([
    api.request("/api/v1/media"),
    api.request("/api/v1/groups/one/messages"),
  ]);
  await refreshStarted.promise;
  refreshReply.resolve(Response.json({ ...dto, access_token: "access-two" }));
  await requests;
  assert.equal(refreshCalls, 1);
  assert.equal(successfulRequests, 2);
});

test("an invalid refresh token clears the account and does not loop", async (t) => {
  const storage = memoryStorage();
  const expiredSession = mock.fn();
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(dto));
  const api = new ApiClient("http://test");
  const repo = new ApiAuthRepository(api, storage, expiredSession);
  await repo.loginWithPassword(dto.user.email, "music123");
  fetch.mock.mockImplementation(async () => expired());
  await assert.rejects(api.request("/api/v1/media"), { code: "TOKEN_EXPIRED" });
  assert.equal(expiredSession.mock.callCount(), 1);
  assert.equal(storage.values.size, 0);
  assert.equal(fetch.mock.callCount(), 3);
  assert.equal(await repo.restoreSession(), null);
});

test("network failures preserve an expired cached session for reconnecting later", async (t) => {
  const storage = memoryStorage();
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ...dto, expires_in: -1 }),
  );
  const api = new ApiClient("http://test");
  await new ApiAuthRepository(api, storage).loginWithPassword(dto.user.email, "music123");
  fetch.mock.mockImplementation(async () => {
    throw new TypeError("Network unavailable");
  });
  const onExpired = mock.fn();
  const repo = new ApiAuthRepository(new ApiClient("http://test"), storage, onExpired);
  assert.equal((await repo.restoreSession())?.user.id, dto.user.id);
  assert.equal(onExpired.mock.callCount(), 0);
  assert.equal(storage.values.size, 1);
});

test("logout cannot be undone by a refresh response that arrives later", async (t) => {
  const refreshStarted = deferred<void>();
  const refreshReply = deferred<Response>();
  const storage = memoryStorage();
  const api = new ApiClient("http://test");
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).endsWith("/auth/token")) {
      if (JSON.parse(String(init?.body)).grant_type === "password") return Response.json(dto);
      refreshStarted.resolve();
      return refreshReply.promise;
    }
    return expired();
  });
  const repo = new ApiAuthRepository(api, storage);
  await repo.loginWithPassword(dto.user.email, "music123");
  const request = assert.rejects(api.request("/api/v1/media"), /session changed/);
  await refreshStarted.promise;
  await repo.logout();
  refreshReply.resolve(Response.json({ ...dto, access_token: "access-two" }));
  await request;
  assert.equal(await repo.restoreSession(), null);
  assert.equal(storage.values.size, 0);
});

test("wrong passwords keep the API error and do not trigger token refresh", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { error: { code: "AUTH_ERROR", message: "Invalid credentials or unverified account." } },
      { status: 401 },
    ),
  );
  const storage = memoryStorage();
  const repo = new ApiAuthRepository(new ApiClient("http://test"), storage);
  await assert.rejects(repo.loginWithPassword(dto.user.email, "wrong"), { code: "AUTH_ERROR" });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(storage.values.size, 0);
});

test("legacy signup tokens are migrated and logout preserves playback preferences", async (t) => {
  const storage = memoryStorage();
  storage.values.set("chilltogether_refresh_token", "legacy-refresh");
  storage.values.set("chilltogether_access_token", "legacy-access");
  storage.values.set("chilltogether_yt_landscape_chat", "OPTION_B_AUTO_ROTATE_PORTRAIT");
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    assert.equal(JSON.parse(String(init?.body)).refresh_token, "legacy-refresh");
    return Response.json(dto);
  });
  const repo = new ApiAuthRepository(new ApiClient("http://test"), storage);
  assert.equal((await repo.restoreSession())?.user.id, dto.user.id);
  await repo.logout();
  assert.deepEqual([...storage.values.keys()], ["chilltogether_yt_landscape_chat"]);
});

test("malformed cached sessions are ignored and pending saves finish before logout clears storage", async () => {
  const storage = memoryStorage();
  storage.values.set("chilltogether_auth_session", "invalid json");
  const store = new AuthSessionStore(storage);
  assert.equal(await store.load(), null);
  const writeStarted = deferred<void>();
  const writeReply = deferred<void>();
  const write = storage.setItemAsync;
  storage.setItemAsync = async (key, value) => {
    writeStarted.resolve();
    await writeReply.promise;
    await write(key, value);
  };
  const user = (await new MockAuthRepository(memoryStorage()).loginWithGoogleOAuth("mock")).user;
  const save = store.save({
    accessToken: "access",
    refreshToken: "refresh",
    expiresIn: 3600,
    user,
  });
  await writeStarted.promise;
  const clear = store.clear();
  writeReply.resolve();
  await Promise.all([save, clear]);
  assert.equal(await store.load(), null);
});

test("mock email login requires verification and checks the registered password", async () => {
  const storage = memoryStorage();
  const repo = new MockAuthRepository(storage);
  await repo.requestEmailOtp(dto.user.email, "Listener", "music123");
  await assert.rejects(repo.loginWithPassword(dto.user.email, "music123"));
  await repo.verifyEmailOtp(dto.user.email, "123456");
  await assert.rejects(repo.loginWithPassword(dto.user.email, "wrong"));
  assert.equal(
    (await repo.loginWithPassword(dto.user.email, "music123")).user.username,
    "Listener",
  );
  assert.ok(await new MockAuthRepository(storage).restoreSession());
  await repo.logout();
  assert.equal(await repo.restoreSession(), null);
});

test("a retried protected request stops after one refresh", async (t) => {
  let refreshCalls = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).endsWith("/auth/token")) {
      if (JSON.parse(String(init?.body)).grant_type === "refresh_token") refreshCalls++;
      return Response.json(dto);
    }
    return expired();
  });
  const api = new ApiClient("http://test");
  const repo = new ApiAuthRepository(api, memoryStorage());
  await repo.loginWithPassword(dto.user.email, "music123");
  await assert.rejects(api.request("/api/v1/media"), { status: 401 });
  assert.equal(refreshCalls, 1);
});

test("mobile repositories sign up, log in, restore and refresh against the real HTTP server", async (t) => {
  const { startLocalDevServer } =
    await import("../../server/src/frameworks-and-drivers/http/local-dev-server");
  const { startTestSmtpServer } = await import("../../server/tests/helpers/smtp-server");
  const smtp = await startTestSmtpServer();
  const environment = {
    PORT: "0",
    JWT_SECRET: "mobile-auth-integration-test-secret",
    ALLOW_DEV_GUEST_AUTH: "false",
    DATABASE_URL: "",
    DYNAMODB_TABLE_NAME: "",
    MUSIC_PROVIDER: "none",
    YOUTUBE_API_KEY: "",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(smtp.port),
    SMTP_SECURE: "false",
    SMTP_USER: "",
    SMTP_PASS: "",
    SMTP_FROM: "ChillTogether <no-reply@example.test>",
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
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const storage = memoryStorage();
  const api = new ApiClient(base);
  const repo = new ApiAuthRepository(api, storage);
  const login = new LoginWithPasswordInteractor(repo);
  await repo.requestEmailOtp(dto.user.email, "Listener", "music123");
  await assert.rejects(login.execute({ email: dto.user.email, password: "music123" }), {
    status: 401,
  });
  const code = smtp.messages[0].match(/verification code is (\d{6})/)![1];
  const verified = await repo.verifyEmailOtp(dto.user.email, code);
  await repo.logout();
  await assert.rejects(login.execute({ email: dto.user.email, password: "incorrect" }), {
    code: "AUTH_ERROR",
  });
  assert.equal(
    (await login.execute({ email: dto.user.email, password: "music123" })).user.id,
    verified.user.id,
  );
  assert.equal(
    (await new ApiAuthRepository(new ApiClient(base), storage).restoreSession())?.user.id,
    verified.user.id,
  );
  api.setAccessToken("expired-access-token");
  const media = await api.request<{ songs: unknown[] }>("/api/v1/media");
  assert.ok(Array.isArray(media.songs));
  await repo.logout();
  await assert.rejects(api.request("/api/v1/media"), { status: 401 });
});
