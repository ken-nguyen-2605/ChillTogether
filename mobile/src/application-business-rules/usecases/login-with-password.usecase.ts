import type { AuthSessionResult } from "../repositories";
import { UseCase } from "./usecase";

export interface LoginWithPasswordInput {
  email: string;
  password: string;
}

/** UC-02a: Authenticate an existing user via email and password. */
export type LoginWithPasswordUseCase = UseCase<LoginWithPasswordInput, AuthSessionResult>;
