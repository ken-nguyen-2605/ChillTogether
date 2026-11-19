import type { AuthSessionResult } from '../repositories/interfaces';
import { UseCase } from './UseCase';

export interface VerifySignUpOtpInput {
  email: string;
  otpCode: string;
}

/** UC-01: Verify the 6-digit email OTP and activate the user account. */
export interface VerifySignUpOtpUseCase
  extends UseCase<VerifySignUpOtpInput, AuthSessionResult> {}
