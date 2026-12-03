import type { AuthSessionResult, IAuthRepository } from "../repositories";
import {
  LoginWithPasswordUseCase,
  type LoginWithPasswordInput,
} from "../usecases/login-with-password.usecase";

/** UC-02a Interactor: Authenticates user credentials via email and password. */
export class LoginWithPasswordInteractor implements LoginWithPasswordUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(input: LoginWithPasswordInput): Promise<AuthSessionResult> {
    const email = input.email.trim().toLowerCase();
    if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Enter a valid email address.");
    }
    if (!input.password) {
      throw new Error("Enter your password.");
    }
    return this.authRepo.loginWithPassword(email, input.password);
  }
}
