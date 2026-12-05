import { INVITE_CODE_PATTERN } from "@enterprise/entities";
import type { IRoomSyncRepository } from "../repositories";
import {
  ShareInviteCodeUseCase,
  type ShareInviteCodeInput,
  type ShareInviteCodeOutput,
} from "../usecases/share-invite-code.usecase";

export class ShareInviteCodeInteractor implements ShareInviteCodeUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: ShareInviteCodeInput): Promise<ShareInviteCodeOutput> {
    const normalized = input.inviteCode.trim().toUpperCase();
    if (!INVITE_CODE_PATTERN.test(normalized)) {
      throw new Error("Invite code must be 6 alphanumeric characters.");
    }

    const roomLabel = input.roomTitle?.trim() || "ChillTogether room";
    const title = `Join my ${roomLabel} on ChillTogether`;
    const shareMessage = `Join my ${roomLabel} on ChillTogether! Invite code: ${normalized}`;

    if (input.action === "COPY") {
      const copiedToClipboard = await this.roomRepo.copyInviteCodeToClipboard(normalized);
      return {
        inviteCode: normalized,
        shareMessage,
        copiedToClipboard,
        shareOutcome: "COPIED_ONLY",
      };
    }

    const shareOutcome = await this.roomRepo.shareInviteCode({
      inviteCode: normalized,
      title,
      message: shareMessage,
    });
    return { inviteCode: normalized, shareMessage, copiedToClipboard: false, shareOutcome };
  }
}
