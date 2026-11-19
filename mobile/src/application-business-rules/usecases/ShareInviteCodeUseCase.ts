import { UseCase } from './UseCase';

export interface ShareInviteCodeInput {
  inviteCode: string;
}

/** UC-04: Copy and share the room's 6-character alphanumeric invite code. */
export interface ShareInviteCodeUseCase extends UseCase<ShareInviteCodeInput, string> {}
