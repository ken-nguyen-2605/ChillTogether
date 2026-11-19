import type { AuthSessionResult, IAuthRepository } from '../repositories/interfaces';
import {
  VerifySignUpOtpUseCase,
  type VerifySignUpOtpInput,
} from '../usecases/VerifySignUpOtpUseCase';

/** UC-01 Interactor: Validates 6-digit OTP and activates the account within < 1.5 s. */
export class VerifySignUpOtpInteractor implements VerifySignUpOtpUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(input: VerifySignUpOtpInput): Promise<AuthSessionResult> {
    // TODO(UC-01): Enforce 6-digit OTP format and handle expired/invalid OTP retries.
    return this.authRepo.verifyEmailOtp(input.email.trim().toLowerCase(), input.otpCode.trim());
  }
}
