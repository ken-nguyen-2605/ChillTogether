import type { AuthSessionResult } from "../repositories";
import { UseCase } from "./usecase";

export interface LoginWithGoogleInput {
  idToken: string;
}

/** UC-02b: Authenticate a user via Google OAuth 2.0 ID token. */
export type LoginWithGoogleUseCase = UseCase<LoginWithGoogleInput, AuthSessionResult>;
