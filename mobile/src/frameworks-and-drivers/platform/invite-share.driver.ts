import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { InviteShareOutcome, ShareInviteCodePayload } from "@application/repositories";

export async function copyTextToNativeClipboard(text: string): Promise<boolean> {
  try {
    return await Clipboard.setStringAsync(text);
  } catch {
    return false;
  }
}

export async function openNativeInviteShareSheet(
  payload: ShareInviteCodePayload,
): Promise<InviteShareOutcome> {
  try {
    const result = await Share.share(
      {
        title: payload.title,
        message: payload.message,
      },
      {
        dialogTitle: `Share Invite Code (${payload.inviteCode})`,
      },
    );
    if (result.action === Share.dismissedAction) {
      return "DISMISSED";
    }
    return "SHARED";
  } catch {
    return "COPIED_ONLY";
  }
}
