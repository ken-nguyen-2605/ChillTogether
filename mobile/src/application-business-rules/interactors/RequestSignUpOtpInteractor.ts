import type { IAuthRepository } from '../repositories/interfaces';
import {
  RequestSignUpOtpUseCase,
  type RequestSignUpOtpInput,
} from '../usecases/RequestSignUpOtpUseCase';

/** UC-01 Interactor: Requests a 6-digit verification OTP for email sign-up. */
export class RequestSignUpOtpInteractor implements RequestSignUpOtpUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(input: RequestSignUpOtpInput): Promise<void> {
    // TODO(UC-01): Validate email format, password strength, and handle duplicate-account errors.
    await this.authRepo.requestEmailOtp(
      input.email.trim().toLowerCase(),
      input.username.trim(),
      input.password,
    );
  }
}
