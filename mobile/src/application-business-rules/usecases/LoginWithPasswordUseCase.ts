import type { AuthSessionResult } from '../repositories/interfaces';
import { UseCase } from './UseCase';

export interface LoginWithPasswordInput {
  email: string;
  password: string;
}

/** UC-02a: Authenticate an existing user via email and password. */
export interface LoginWithPasswordUseCase
  extends UseCase<LoginWithPasswordInput, AuthSessionResult> {}
