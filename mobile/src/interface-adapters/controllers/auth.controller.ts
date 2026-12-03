import type { AuthSessionResult } from "@application/repositories";
import type {
  RequestSignUpOtpInput,
  RequestSignUpOtpUseCase,
  ResendSignUpOtpUseCase,
  VerifySignUpOtpUseCase,
} from "@application/usecases";

export class AuthController {
  constructor(
    private readonly requestSignUpOtp: RequestSignUpOtpUseCase,
    private readonly verifySignUpOtp: VerifySignUpOtpUseCase,
    private readonly resendSignUpOtp: ResendSignUpOtpUseCase,
  ) {}

  requestOtp(input: RequestSignUpOtpInput): Promise<void> {
    return this.requestSignUpOtp.execute(input);
  }

  verifyOtp(email: string, otpCode: string): Promise<AuthSessionResult> {
    return this.verifySignUpOtp.execute({ email, otpCode });
  }

  resendOtp(email: string): Promise<void> {
    return this.resendSignUpOtp.execute({ email });
  }
}
