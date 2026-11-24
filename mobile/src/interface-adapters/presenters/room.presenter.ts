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
  roomTitle: string;
  inviteCode: string;
  mode: "MUSIC" | "YOUTUBE";
  showSongQueue: boolean;
  playerTitle: string;
  isPlaying: boolean;
  playbackPositionMs: number;
  durationMs: number;
  thumbnailUrl: string | null;
  streamUrl: string | null;
  participantCount: number;
  statusBannerText: string | null;
}

export class RoomPresenter {
  presentRoom(session: RoomSession | null, status: RoomConnectionStatus): RoomViewModel {
    if (!session || status === "SYNCING") {
      const fallbackMode = session?.mode ?? "MUSIC";
      return {
        isEmptyRoom: false,
        isLoadingSync: true,
        isConnectionLost: false,
        roomTitle: fallbackMode === "YOUTUBE" ? "Watch Party" : "Music Room",
        inviteCode: session?.inviteCode ?? "------",
        mode: fallbackMode,
        showSongQueue: false,
        playerTitle: "Syncing clock with host...",
        isPlaying: false,
        playbackPositionMs: 0,
        durationMs: 0,
        thumbnailUrl: null,
        streamUrl: null,
        participantCount: session?.activeParticipantCount ?? 1,
        statusBannerText: "Syncing clock with host... Matching everyone to the same moment.",
      };
    }

    const isEmpty = session.currentMedia === null;
    const isLost = status === "CONNECTION_LOST";

    return {
      isEmptyRoom: isEmpty,
      isLoadingSync: false,
      isConnectionLost: isLost,
      roomTitle: session.mode === "YOUTUBE" ? "Watch Party" : "Music Room",
      inviteCode: session.inviteCode,
      mode: session.mode,
      showSongQueue: session.mode === "MUSIC" && !isEmpty,
      playerTitle: session.currentMedia?.title ?? "THE ROOM IS READY",
      isPlaying: session.isPlaying,
      playbackPositionMs: session.playbackPositionMs,
      durationMs: session.currentMedia?.durationMs ?? 0,
      thumbnailUrl: session.currentMedia?.thumbnailUrl ?? null,
      streamUrl: session.currentMedia?.streamUrl ?? null,
      participantCount: session.activeParticipantCount,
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
