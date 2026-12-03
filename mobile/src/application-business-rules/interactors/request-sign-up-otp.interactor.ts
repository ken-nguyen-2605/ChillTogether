import type { IAuthRepository } from "../repositories";
import {
  RequestSignUpOtpUseCase,
  type RequestSignUpOtpInput,
} from "../usecases/request-sign-up-otp.usecase";

/** UC-01 Interactor: Requests a 6-digit verification OTP for email sign-up. */
export class RequestSignUpOtpInteractor implements RequestSignUpOtpUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(input: RequestSignUpOtpInput): Promise<void> {
    const email = input.email.trim().toLowerCase();
    if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Enter a valid email address.");
    }
    if (input.password.length < 6 || input.password.length > 128) {
      throw new Error("Password must contain 6 to 128 characters.");
    }
    if (input.username.trim().length > 64) {
      throw new Error("Username must be at most 64 characters.");
    }
    await this.authRepo.requestEmailOtp(email, input.username.trim(), input.password);
  }
}
