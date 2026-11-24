import { UseCase } from "./usecase";

export interface ShareInviteCodeInput {
  inviteCode: string;
}

/** UC-04: Copy and share the room's 6-character alphanumeric invite code. */
export type ShareInviteCodeUseCase = UseCase<ShareInviteCodeInput, string>;
