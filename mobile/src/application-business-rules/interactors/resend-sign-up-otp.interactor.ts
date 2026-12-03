import type { IAuthRepository } from "../repositories";
import type { ResendSignUpOtpUseCase } from "../usecases/resend-sign-up-otp.usecase";

export class ResendSignUpOtpInteractor implements ResendSignUpOtpUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(input: { email: string }): Promise<void> {
    await this.authRepo.resendEmailOtp(input.email.trim().toLowerCase());
  }
}
