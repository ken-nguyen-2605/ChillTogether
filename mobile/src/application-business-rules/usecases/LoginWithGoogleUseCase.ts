import type { AuthSessionResult } from '../repositories/interfaces';
import { UseCase } from './UseCase';

export interface LoginWithGoogleInput {
  idToken: string;
}

/** UC-02b: Authenticate a user via Google OAuth 2.0 ID token. */
export interface LoginWithGoogleUseCase
  extends UseCase<LoginWithGoogleInput, AuthSessionResult> {}
