export interface IOtpEmailSender {
  sendOtp(email: string, code: string): Promise<void>;
}
