import type { AuthSessionResult, IAuthRepository } from "../repositories";
import type { LogoutUseCase, RestoreAuthSessionUseCase } from "../usecases/auth-session.usecases";

export class RestoreAuthSessionInteractor implements RestoreAuthSessionUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  execute(): Promise<AuthSessionResult | null> {
    return this.authRepo.restoreSession();
  }
}

export class LogoutInteractor implements LogoutUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  execute(): Promise<void> {
    return this.authRepo.logout();
  }
}
