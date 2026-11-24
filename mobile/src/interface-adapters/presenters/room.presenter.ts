import type { RoomSession, YoutubeLandscapeChatOption } from "@enterprise/entities";

/**
 * Layer 3 (Interface Adapters): Formats RoomSession state into UI view models,
 * including secondary states (loading/empty/error) and UC-11 landscape chat behavior.
 */

export type RoomConnectionStatus = "SYNCING" | "CONNECTED" | "CONNECTION_LOST";

export interface YoutubeChatLayoutBehavior {
  shouldRotateToPortrait: boolean;
  showHorizontalOverlayHidingVideo: boolean;
  focusKeyboardImmediately: boolean;
}

export interface RoomViewModel {
  isEmptyRoom: boolean;
  isLoadingSync: boolean;
  isConnectionLost: boolean;
  inviteCode: string;
  mode: "MUSIC" | "YOUTUBE";
  showSongQueue: boolean;
  playerTitle: string;
  statusBannerText: string | null;
}

export class RoomPresenter {
  presentRoom(session: RoomSession | null, status: RoomConnectionStatus): RoomViewModel {
    if (!session || status === "SYNCING") {
      return {
        isEmptyRoom: false,
        isLoadingSync: true,
        isConnectionLost: false,
        inviteCode: session?.inviteCode ?? "------",
        mode: session?.mode ?? "MUSIC",
        showSongQueue: false,
        playerTitle: "Syncing clock with host...",
        statusBannerText: "Syncing clock with host... Matching everyone to the same moment.",
      };
    }

    const isEmpty = session.currentMedia === null;
    const isLost = status === "CONNECTION_LOST";

    return {
      isEmptyRoom: isEmpty,
      isLoadingSync: false,
      isConnectionLost: isLost,
      inviteCode: session.inviteCode,
      mode: session.mode,
      showSongQueue: session.mode === "MUSIC" && !isEmpty,
      playerTitle: session.currentMedia?.title ?? "THE ROOM IS READY",
      statusBannerText: isLost ? "Connection lost — Buffering from cache. Retrying..." : null,
    };
  }

  /** Resolves UC-11 behavior when tapping Chat while watching YouTube in landscape. */
  resolveLandscapeYoutubeChatTap(
    isLandscape: boolean,
    preference: YoutubeLandscapeChatOption,
  ): YoutubeChatLayoutBehavior {
    if (!isLandscape) {
      return {
        shouldRotateToPortrait: false,
        showHorizontalOverlayHidingVideo: false,
        focusKeyboardImmediately: true,
      };
    }
    if (preference === "OPTION_B_AUTO_ROTATE_PORTRAIT") {
      return {
        shouldRotateToPortrait: true,
        showHorizontalOverlayHidingVideo: false,
        focusKeyboardImmediately: true,
      };
    }
    return {
      shouldRotateToPortrait: false,
      showHorizontalOverlayHidingVideo: true,
      focusKeyboardImmediately: true,
    };
  }
}
