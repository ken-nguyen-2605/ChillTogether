import type { InviteShareOutcome } from "../repositories";
import { UseCase } from "./usecase";

export interface ShareInviteCodeInput {
  inviteCode: string;
  roomTitle?: string;
  onCopied?: () => void;
}

export interface ShareInviteCodeOutput {
  inviteCode: string;
  shareMessage: string;
  copiedToClipboard: boolean;
  shareOutcome: InviteShareOutcome;
}

export type ShareInviteCodeUseCase = UseCase<ShareInviteCodeInput, ShareInviteCodeOutput>;
