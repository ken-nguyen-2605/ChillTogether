import type { InviteShareOutcome } from "../repositories";
import { UseCase } from "./usecase";

/**
 * COPY  → put the invite code on the clipboard only (room header code chip).
 * SHARE → open the native share sheet only (room "Share Code" menu item).
 */
export type InviteCodeAction = "COPY" | "SHARE";

export interface ShareInviteCodeInput {
  inviteCode: string;
  action: InviteCodeAction;
  roomTitle?: string;
}

export interface ShareInviteCodeOutput {
  inviteCode: string;
  shareMessage: string;
  copiedToClipboard: boolean;
  /** "COPIED_ONLY" when no share sheet was opened (COPY action, or the share sheet failed). */
  shareOutcome: InviteShareOutcome;
}

export type ShareInviteCodeUseCase = UseCase<ShareInviteCodeInput, ShareInviteCodeOutput>;
