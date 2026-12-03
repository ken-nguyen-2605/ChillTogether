import type { UseCase } from "./usecase";

export type ResendSignUpOtpUseCase = UseCase<{ email: string }, void>;
