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

export type SyncBadgeLabel = "LIVE SYNC" | "SYNCING" | "PLAYING FROM CACHE";

export interface RoomViewModel {
  isEmptyRoom: boolean;
  isLoadingSync: boolean;
  isConnectionLost: boolean;
  connectionStatus: RoomConnectionStatus;
  syncBadgeLabel: SyncBadgeLabel;
  roomTitle: string;
  inviteCode: string;
  mode: "MUSIC" | "YOUTUBE";
  showSongQueue: boolean;
  mediaId: string | null;
  playerTitle: string;
  isPlaying: boolean;
  playbackPositionMs: number;
  serverTimestampMs: number;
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
        isEmptyRoom: session ? session.currentMedia === null : false,
        isLoadingSync: true,
        isConnectionLost: false,
        connectionStatus: "SYNCING",
        syncBadgeLabel: "SYNCING",
        roomTitle: fallbackMode === "YOUTUBE" ? "Watch Party" : "Music Room",
        inviteCode: session?.inviteCode ?? "------",
        mode: fallbackMode,
        showSongQueue: fallbackMode === "MUSIC" && Boolean(session?.currentMedia),
        mediaId: session?.currentMedia?.id ?? null,
        playerTitle: session?.currentMedia?.title ?? "Syncing clock with host...",
        isPlaying: session?.isPlaying ?? false,
        playbackPositionMs: session?.playbackPositionMs ?? 0,
        serverTimestampMs: session?.serverTimestampMs ?? Date.now(),
        durationMs: session?.currentMedia?.durationMs ?? 0,
        thumbnailUrl: session?.currentMedia?.thumbnailUrl ?? null,
        streamUrl: session?.currentMedia?.streamUrl ?? null,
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
      connectionStatus: status,
      syncBadgeLabel: isLost ? "PLAYING FROM CACHE" : "LIVE SYNC",
      roomTitle: session.mode === "YOUTUBE" ? "Watch Party" : "Music Room",
      inviteCode: session.inviteCode,
      mode: session.mode,
      showSongQueue: session.mode === "MUSIC" && !isEmpty,
      mediaId: session.currentMedia?.id ?? null,
      playerTitle: session.currentMedia?.title ?? "THE ROOM IS READY",
      isPlaying: session.isPlaying,
      playbackPositionMs: session.playbackPositionMs,
      serverTimestampMs: session.serverTimestampMs,
      durationMs: session.currentMedia?.durationMs ?? 0,
      thumbnailUrl: session.currentMedia?.thumbnailUrl ?? null,
      streamUrl: session.currentMedia?.streamUrl ?? null,
      participantCount: session.activeParticipantCount,
      statusBannerText: isLost
        ? "PLAYING FROM CACHE — Connection lost. Tap Retry Sync to resynchronize."
        : null,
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
