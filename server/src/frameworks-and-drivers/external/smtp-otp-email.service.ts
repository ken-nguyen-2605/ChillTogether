import nodemailer from 'nodemailer';
import type { IOtpEmailSender } from '../../application-business-rules/services/index.js';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export class SmtpOtpEmailSender implements IOtpEmailSender {
  constructor(private readonly config: SmtpConfig) {}

  async sendOtp(email: string, code: string): Promise<void> {
    const { host, port, secure, user, pass, from } = this.config;
    if (!host || !from || Boolean(user) !== Boolean(pass)) {
      throw new Error('SMTP configuration is incomplete.');
    }
    const transport = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass } : undefined,
      requireTLS: !secure && host !== '127.0.0.1' && host !== 'localhost',
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
    await transport.sendMail({
      from,
      to: email,
      subject: 'Your ChillTogether verification code',
      text: `Your verification code is ${code}.\n\nIt expires in 10 minutes. If you did not request this code, you can ignore this email.`,
    });
  }
}
