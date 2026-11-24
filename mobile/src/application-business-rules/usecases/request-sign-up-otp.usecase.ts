import { UseCase } from "./usecase";

export interface RequestSignUpOtpInput {
  email: string;
  username: string;
  password: string;
}

/** UC-01: Request a 6-digit email OTP to initiate account registration. */
export type RequestSignUpOtpUseCase = UseCase<RequestSignUpOtpInput, void>;
