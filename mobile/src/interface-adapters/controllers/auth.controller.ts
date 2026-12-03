import type { AuthSessionResult } from "@application/repositories";
import type {
  LoginWithPasswordUseCase,
  LogoutUseCase,
  RequestSignUpOtpInput,
  RequestSignUpOtpUseCase,
  ResendSignUpOtpUseCase,
  RestoreAuthSessionUseCase,
  VerifySignUpOtpUseCase,
} from "@application/usecases";

export class AuthController {
  constructor(
    private readonly requestSignUpOtp: RequestSignUpOtpUseCase,
    private readonly verifySignUpOtp: VerifySignUpOtpUseCase,
    private readonly resendSignUpOtp: ResendSignUpOtpUseCase,
    private readonly loginWithPassword: LoginWithPasswordUseCase,
    private readonly restoreAuthSession: RestoreAuthSessionUseCase,
    private readonly signOut: LogoutUseCase,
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

  login(email: string, password: string): Promise<AuthSessionResult> {
    return this.loginWithPassword.execute({ email, password });
  }

  restoreSession(): Promise<AuthSessionResult | null> {
    return this.restoreAuthSession.execute();
  }

  logout(): Promise<void> {
    return this.signOut.execute();
  }
}
