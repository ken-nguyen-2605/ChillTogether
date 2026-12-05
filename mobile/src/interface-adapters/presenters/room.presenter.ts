import type { RoomSession, YoutubeLandscapeChatOption } from "@enterprise/entities";

/**
 * Layer 3 (Interface Adapters): Formats RoomSession state into UI view models,
 * including secondary states (loading/empty/error) and UC-11 landscape chat behavior.
 */

export type RoomConnectionStatus = "SYNCING" | "CONNECTED" | "CONNECTION_LOST";

export interface YoutubeChatLayoutBehavior {
  shouldRotateToPortrait: boolean;
  /** Landscape: show chat in a side panel next to the (still visible) video. */
  showSideChatPanel: boolean;
  focusKeyboardImmediately: boolean;
}

export type SyncBadgeLabel = "LIVE SYNC" | "SYNCING" | "RECONNECTING";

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
  /**
   * `initialSyncPending` gates the full-screen sync skeleton to the first sync after entering a room.
   * Later SYNCING transitions (reconnects/resyncs) keep the player mounted and only show the banner,
   * so the video never unmounts/remounts on a flapping connection.
   */
  presentRoom(
    session: RoomSession | null,
    status: RoomConnectionStatus,
    initialSyncPending = true,
  ): RoomViewModel {
    if (!session || (status === "SYNCING" && initialSyncPending)) {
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
        showSongQueue: fallbackMode === "MUSIC",
        mediaId: session?.currentMedia?.id ?? null,
        playerTitle: session?.currentMedia?.title ?? "Connecting...",
        isPlaying: session?.isPlaying ?? false,
        playbackPositionMs: session?.playbackPositionMs ?? 0,
        serverTimestampMs: session?.serverTimestampMs ?? Date.now(),
        durationMs: session?.currentMedia?.durationMs ?? 0,
        thumbnailUrl: session?.currentMedia?.thumbnailUrl ?? null,
        streamUrl: session?.currentMedia?.streamUrl ?? null,
        participantCount: session?.activeParticipantCount ?? 1,
        statusBannerText: null,
      };
    }

    const isEmpty = session.currentMedia === null;
    const isLost = status === "CONNECTION_LOST";
    const isResyncing = status === "SYNCING";

    return {
      isEmptyRoom: isEmpty,
      isLoadingSync: false,
      isConnectionLost: isLost,
      connectionStatus: status,
      syncBadgeLabel: isLost ? "RECONNECTING" : isResyncing ? "SYNCING" : "LIVE SYNC",
      roomTitle: session.mode === "YOUTUBE" ? "Watch Party" : "Music Room",
      inviteCode: session.inviteCode,
      mode: session.mode,
      showSongQueue: session.supportsQueue(),
      mediaId: session.currentMedia?.id ?? null,
      playerTitle: session.currentMedia?.title ?? "THE ROOM IS READY",
      isPlaying: session.isPlaying,
      playbackPositionMs: session.playbackPositionMs,
      serverTimestampMs: session.serverTimestampMs,
      durationMs: session.currentMedia?.durationMs ?? 0,
      thumbnailUrl: session.currentMedia?.thumbnailUrl ?? null,
      streamUrl: session.currentMedia?.streamUrl ?? null,
      participantCount: session.activeParticipantCount,
      statusBannerText: null,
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
        showSideChatPanel: false,
        focusKeyboardImmediately: true,
      };
    }
    if (preference === "OPTION_B_AUTO_ROTATE_PORTRAIT") {
      return {
        shouldRotateToPortrait: true,
        showSideChatPanel: false,
        focusKeyboardImmediately: true,
      };
    }
    // OPTION_A: chat opens in a panel beside the still-visible video (YouTube API policy requires
    // the player to stay visible, unobscured and >= 200x200 while it plays). Focus the input right
    // away: people open chat to react to what just happened. The player is pinned to the top of
    // the stage, so the keyboard covers empty space rather than the video.
    return {
      shouldRotateToPortrait: false,
      showSideChatPanel: true,
      focusKeyboardImmediately: true,
    };
  }
}
