import type { AuthSessionResult, IAuthRepository } from '../repositories/interfaces';
import {
  LoginWithPasswordUseCase,
  type LoginWithPasswordInput,
} from '../usecases/LoginWithPasswordUseCase';

/** UC-02a Interactor: Authenticates user credentials via email and password. */
export class LoginWithPasswordInteractor implements LoginWithPasswordUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(input: LoginWithPasswordInput): Promise<AuthSessionResult> {
    // TODO(UC-02): Validate inputs, map AUTH_ERROR responses, and initialize local session cache.
    return this.authRepo.loginWithPassword(input.email.trim().toLowerCase(), input.password);
  }
}
