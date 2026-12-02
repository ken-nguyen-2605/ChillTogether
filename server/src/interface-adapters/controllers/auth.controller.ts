import type { AuthTokenRequest } from '../../types/contracts.js';
import type {
  IssueAuthTokenUseCase,
  SignUpUseCase,
  VerifyOtpUseCase,
} from '../../application-business-rules/usecases/index.js';
import type { HttpResponse } from '../presenters/response.presenter.js';

/**
 * Layer 3 (Interface Adapters): Auth HTTP controller.
 */
export class AuthController {
  constructor(
    private readonly signUpUseCase: SignUpUseCase,
    private readonly verifyOtpUseCase: VerifyOtpUseCase,
    private readonly issueAuthTokenUseCase: IssueAuthTokenUseCase,
  ) {}

  async signUp(body: {
    email?: string;
    username?: string;
    password?: string;
  }): Promise<HttpResponse<{ message: string; email: string }>> {
    const result = await this.signUpUseCase.execute(body);
    return { statusCode: 201, body: result };
  }

  async verifyOtp(body: { email?: string; otp_code?: string }): Promise<HttpResponse> {
    const result = await this.verifyOtpUseCase.execute(body);
    return { statusCode: 200, body: result };
  }

  async issueToken(body: AuthTokenRequest): Promise<HttpResponse> {
    const result = await this.issueAuthTokenUseCase.execute(body);
    return { statusCode: 200, body: result };
  }
}
