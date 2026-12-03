import type { AuthSessionResult, IAuthRepository } from "../repositories";
import {
  VerifySignUpOtpUseCase,
  type VerifySignUpOtpInput,
} from "../usecases/verify-sign-up-otp.usecase";

/** UC-01 Interactor: Validates 6-digit OTP and activates the account within < 1.5 s. */
export class VerifySignUpOtpInteractor implements VerifySignUpOtpUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(input: VerifySignUpOtpInput): Promise<AuthSessionResult> {
    if (!/^\d{6}$/.test(input.otpCode.trim())) {
      throw new Error("Enter the 6-digit verification code.");
    }
    return this.authRepo.verifyEmailOtp(input.email.trim().toLowerCase(), input.otpCode.trim());
  }
}
