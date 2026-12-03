import type { AuthSessionResult } from "../repositories";
import type { UseCase } from "./usecase";

export type RestoreAuthSessionUseCase = UseCase<void, AuthSessionResult | null>;
export type LogoutUseCase = UseCase<void, void>;
