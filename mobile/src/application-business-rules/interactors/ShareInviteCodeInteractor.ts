import { INVITE_CODE_PATTERN } from '@enterprise/entities';
import type { IRoomSyncRepository } from '../repositories/interfaces';
import {
  ShareInviteCodeUseCase,
  type ShareInviteCodeInput,
} from '../usecases/ShareInviteCodeUseCase';

/** UC-04 Interactor: Validates and copies the 6-character invite code for sharing. */
export class ShareInviteCodeInteractor implements ShareInviteCodeUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: ShareInviteCodeInput): Promise<string> {
    // TODO(UC-04): Trigger native OS share sheet alongside clipboard copy.
    const normalized = input.inviteCode.trim().toUpperCase();
    if (!INVITE_CODE_PATTERN.test(normalized)) {
      throw new Error('Invite code must be 6 alphanumeric characters.');
    }
    await this.roomRepo.copyInviteCodeToClipboard(normalized);
    return normalized;
  }
}
