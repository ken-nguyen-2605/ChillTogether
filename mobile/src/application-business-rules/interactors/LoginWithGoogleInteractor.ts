import type { AuthSessionResult, IAuthRepository } from '../repositories/interfaces';
import {
  LoginWithGoogleUseCase,
  type LoginWithGoogleInput,
} from '../usecases/LoginWithGoogleUseCase';

/** UC-02b Interactor: Exchanges a Google OAuth 2.0 token for an app session. */
export class LoginWithGoogleInteractor implements LoginWithGoogleUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(input: LoginWithGoogleInput): Promise<AuthSessionResult> {
    // TODO(UC-02): Verify non-empty Google idToken and handle OAuth cancellation gracefully.
    return this.authRepo.loginWithGoogleOAuth(input.idToken.trim());
  }
}
