import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { ChatMessage, MediaItem, QueueItem } from "@enterprise/entities";
import type { RoomViewModel } from "@interface/presenters/room.presenter";
import {
  computeExpectedPlaybackPositionMs,
  extractYoutubeVideoId,
} from "../../media/media-url-utils";
import { useAudioSyncPlayer } from "../../media/useAudioSyncPlayer";
import { YoutubeSyncPlayer } from "../../media/YoutubeSyncPlayer";
import { formatDuration } from "../components/MediaDiscoverySections";
import { SharedQueueDrawer, type QueueDrawerTab } from "../components/SharedQueueDrawer";
import { SyncSeekBar } from "../components/SyncSeekBar";

/**
 * Layer 4 (Frameworks & Drivers): Synchronized Room screen supporting YouTube Watch Party
 * (`react-native-youtube-iframe`), Music Mode (`expo-audio`), interactive Play/Pause/Seek,
 * `LIVE SYNC` / `PLAYING FROM CACHE` status indicators, quick reactions, and real-time Room Chat.
 */

export interface RoomScreenProps {
  viewModel: RoomViewModel;
  messages: ChatMessage[];
  queue?: QueueItem[];
  currentUserId?: string;
  clockOffsetMs?: number;
  onTogglePlayPause: (currentPositionMs: number) => void;
  onSeek: (targetPositionMs: number) => void;
  onSearchQueueSongs?: (query: string) => Promise<MediaItem[]>;
  onAddSongToQueue?: (media: MediaItem) => Promise<void>;
  onSwitchMode: () => void;
  onShareInviteCode: () => void;
  onSendMessage: (content: string) => void;
  onSendReaction: (emoji: string) => void;
  onRetrySync: () => void;
  onLeaveRoom: () => void;
}

const QUICK_REACTIONS = ["🔥", "😂", "😮", "💜"] as const;

const AVATAR_COLORS = ["#E57373", "#64B5F6", "#FFD54F", "#81C784"] as const;

const SKIP_STEP_MS = 10_000;

function formatMessageTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function getSenderDisplayName(senderId: string, currentUserId: string): string {
  if (senderId === currentUserId || senderId === "You") {
    return "You";
  }
  if (senderId.startsWith("usr_")) {
    return "Guest";
  }
  return senderId;
}

export function RoomScreen({
  viewModel,
  messages,
  queue = [],
  currentUserId = "user_local",
  clockOffsetMs = 0,
  onTogglePlayPause,
  onSeek,
  onSearchQueueSongs,
  onAddSongToQueue,
  onSwitchMode,
  onShareInviteCode,
  onSendMessage,
  onSendReaction,
  onRetrySync,
  onLeaveRoom,
}: RoomScreenProps): React.JSX.Element {
  const chatScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const [draftMessage, setDraftMessage] = useState("");
  const [showMenu, setShowMenu] = useState(false);
  const [isFullscreenStage, setIsFullscreenStage] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [stageLayout, setStageLayout] = useState({ width: 0, height: 0 });
  const [youtubeErrorState, setYoutubeErrorState] = useState<{
    videoId: string | null;
    message: string;
  } | null>(null);
  const [detectedDurationState, setDetectedDurationState] = useState<{
    videoId: string | null;
    durationMs: number;
  } | null>(null);
  const [reportedYoutubePos, setReportedYoutubePos] = useState<{
    stamp: number;
    positionMs: number;
  } | null>(null);
  const [youtubeClockNowMs, setYoutubeClockNowMs] = useState(() => Date.now());
  const [scrubPreviewMs, setScrubPreviewMs] = useState<number | null>(null);
  const [showStageOverlay, setShowStageOverlay] = useState(true);
  const [isQueueDrawerOpen, setIsQueueDrawerOpen] = useState(false);
  const [queueDrawerTab, setQueueDrawerTab] = useState<QueueDrawerTab>("QUEUE");

  function openQueueDrawer(tab: QueueDrawerTab): void {
    if (!viewModel.showSongQueue) {
      return;
    }
    setQueueDrawerTab(tab);
    setIsQueueDrawerOpen(true);
  }

  const youtubeVideoId = useMemo(
    () =>
      viewModel.mode === "YOUTUBE"
        ? extractYoutubeVideoId(viewModel.streamUrl, viewModel.mediaId)
        : null,
    [viewModel.mode, viewModel.streamUrl, viewModel.mediaId],
  );

  const youtubeError =
    youtubeErrorState?.videoId === youtubeVideoId ? youtubeErrorState.message : null;
  const detectedYoutubeDurationMs =
    detectedDurationState?.videoId === youtubeVideoId ? detectedDurationState.durationMs : 0;
  const effectiveYoutubeDurationMs =
    viewModel.durationMs > 0 ? viewModel.durationMs : detectedYoutubeDurationMs;

  // Keep YouTube fallback clock ticking smoothly when iframe is loading or errored.
  useEffect(() => {
    if (viewModel.mode !== "YOUTUBE" || !viewModel.isPlaying || viewModel.isEmptyRoom) {
      return;
    }

    const timer = setInterval(() => {
      setYoutubeClockNowMs(Date.now());
    }, 500);
    return () => {
      clearInterval(timer);
    };
  }, [viewModel.mode, viewModel.isPlaying, viewModel.isEmptyRoom]);

  const fallbackYoutubePositionMs = computeExpectedPlaybackPositionMs({
    isPlaying: viewModel.isPlaying,
    playbackPositionMs: viewModel.playbackPositionMs,
    serverTimestampMs: viewModel.serverTimestampMs,
    durationMs: effectiveYoutubeDurationMs,
    clockOffsetMs,
    nowMs: youtubeClockNowMs,
  });

  const youtubePositionMs =
    reportedYoutubePos?.stamp === viewModel.serverTimestampMs
      ? reportedYoutubePos.positionMs
      : fallbackYoutubePositionMs;

  const handleYoutubePositionChange = useCallback(
    (positionMs: number) => {
      setReportedYoutubePos({ stamp: viewModel.serverTimestampMs, positionMs });
    },
    [viewModel.serverTimestampMs],
  );

  const handleYoutubeDurationDetected = useCallback(
    (durationMs: number) => {
      setDetectedDurationState({ videoId: youtubeVideoId, durationMs });
    },
    [youtubeVideoId],
  );

  const handleYoutubePlayerError = useCallback(
    (message: string) => {
      setYoutubeErrorState({ videoId: youtubeVideoId, message });
    },
    [youtubeVideoId],
  );

  // Music mode synchronized audio player (Expo Audio with <= 500 ms drift correction).
  const audioPlayer = useAudioSyncPlayer({
    enabled: viewModel.mode === "MUSIC" && !viewModel.isEmptyRoom,
    streamUrl: viewModel.streamUrl,
    isPlaying: viewModel.isPlaying,
    playbackPositionMs: viewModel.playbackPositionMs,
    serverTimestampMs: viewModel.serverTimestampMs,
    durationMs: viewModel.durationMs,
    clockOffsetMs,
  });

  const activeDurationMs =
    viewModel.mode === "MUSIC" ? audioPlayer.durationMs : effectiveYoutubeDurationMs;
  const activePositionMs = viewModel.mode === "MUSIC" ? audioPlayer.positionMs : youtubePositionMs;
  const displayElapsedMs = scrubPreviewMs ?? activePositionMs;

  const listenerLabel = `${viewModel.participantCount} ${
    viewModel.participantCount === 1 ? "listener" : "listeners"
  }`;

  const syncDotColor = viewModel.connectionStatus === "CONNECTED" ? "#22C55E" : "#F59E0B";
  const headerSyncText =
    viewModel.connectionStatus === "CONNECTED"
      ? `Synced · ${listenerLabel}`
      : viewModel.connectionStatus === "SYNCING"
        ? `Syncing · ${listenerLabel}`
        : `Playing from cache · ${listenerLabel}`;

  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setStageLayout((prev) =>
      Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
        ? prev
        : { width, height },
    );
  }, []);

  const handleSeekByDelta = useCallback(
    (deltaMs: number) => {
      const next = Math.max(
        0,
        activeDurationMs > 0
          ? Math.min(activeDurationMs, activePositionMs + deltaMs)
          : activePositionMs + deltaMs,
      );
      setScrubPreviewMs(null);
      onSeek(next);
    },
    [activeDurationMs, activePositionMs, onSeek],
  );

  const handleSeekComplete = useCallback(
    (targetMs: number) => {
      setScrubPreviewMs(null);
      onSeek(targetMs);
    },
    [onSeek],
  );

  function handleSharePress(): void {
    onShareInviteCode();
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 1800);
  }

  function handleSendPress(): void {
    const trimmed = draftMessage.trim();
    if (!trimmed) {
      return;
    }
    setDraftMessage("");
    onSendMessage(trimmed);
  }

  const controlsVisible = showStageOverlay || !viewModel.isPlaying || viewModel.isEmptyRoom;

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-[#0B0B12]"
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      {/* Top Header Bar */}
      <View className="px-4 pt-2 pb-3 flex-row items-center justify-between">
        <Pressable
          className="w-10 h-10 rounded-full items-center justify-center"
          hitSlop={8}
          onPress={onLeaveRoom}
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </Pressable>

        <View className="flex-1 items-center px-2">
          <Text className="text-[17px] font-bold text-white" numberOfLines={1}>
            {viewModel.roomTitle}
          </Text>
          <View className="flex-row items-center gap-2 mt-0.5">
            <View className="flex-row items-center gap-1.5">
              <View className="w-2 h-2 rounded-full" style={{ backgroundColor: syncDotColor }} />
              <Text className="text-xs text-[#9E9EB8]">{headerSyncText}</Text>
            </View>
            <Pressable
              className="px-2 py-0.5 rounded-full bg-[#1C192E] border border-[#2D264B]"
              onPress={handleSharePress}
            >
              <Text className="text-[10px] font-bold text-[#C4B5FD]">
                {copiedNotice ? "Shared!" : `Code: ${viewModel.inviteCode}`}
              </Text>
            </Pressable>
          </View>
        </View>

        <Pressable
          className="w-10 h-10 rounded-full items-center justify-center"
          hitSlop={8}
          onPress={() => setShowMenu((prev) => !prev)}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      {/* Optional Overflow Action Bar */}
      {showMenu ? (
        <View className="mx-4 mb-2.5 p-2 rounded-2xl bg-[#161624] border border-[#26263A] flex-row items-center justify-between gap-2">
          <Pressable
            className="flex-1 py-2 px-3 rounded-xl bg-[#211B38] items-center"
            onPress={() => {
              setShowMenu(false);
              handleSharePress();
            }}
          >
            <Text className="text-xs font-semibold text-[#DDD6FE]">Share Code</Text>
          </Pressable>
          <Pressable
            className="flex-1 py-2 px-3 rounded-xl bg-[#1F1F30] items-center"
            onPress={() => {
              setShowMenu(false);
              onSwitchMode();
            }}
          >
            <Text className="text-xs font-semibold text-white">
              {viewModel.mode === "MUSIC" ? "YouTube Mode" : "Music Mode"}
            </Text>
          </Pressable>
          <Pressable
            className="py-2 px-3 rounded-xl bg-[#311722] items-center"
            onPress={() => {
              setShowMenu(false);
              onLeaveRoom();
            }}
          >
            <Text className="text-xs font-semibold text-[#FCA5A5]">Leave</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Sync / Connection-Lost Recovery Banner ("PLAYING FROM CACHE" / "Retry Sync") */}
      {viewModel.statusBannerText ? (
        <View className="mx-4 mb-2.5 bg-[#3B2F12] border border-[#6B4F14] rounded-xl p-3 flex-row justify-between items-center gap-2.5">
          <View className="flex-1 gap-1">
            {viewModel.isConnectionLost ? (
              <View className="flex-row items-center gap-1.5">
                <View className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                <Text className="text-[10px] font-extrabold tracking-wider text-[#FBBF24] uppercase">
                  PLAYING FROM CACHE
                </Text>
              </View>
            ) : null}
            <Text className="text-[#FDE68A] text-xs">{viewModel.statusBannerText}</Text>
          </View>
          {viewModel.isConnectionLost ? (
            <Pressable
              className="min-h-[36px] px-3.5 rounded-lg bg-[#F59E0B] justify-center items-center"
              onPress={onRetrySync}
            >
              <Text className="text-[#111827] font-bold text-xs">Retry Sync</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Media Stage: YouTube Watch Party vs Music Mode */}
      {viewModel.mode === "YOUTUBE" ? (
        <View
          className={`${
            isFullscreenStage ? "flex-1" : "aspect-video"
          } w-full bg-[#151226] relative overflow-hidden`}
          onLayout={handleStageLayout}
        >
          {/* Embedded YouTube Player (react-native-youtube-iframe) or Thumbnail Fallback */}
          {youtubeVideoId && !youtubeError && !viewModel.isEmptyRoom && stageLayout.width > 0 ? (
            <View className="w-full h-full items-center justify-center bg-black">
              <YoutubeSyncPlayer
                videoId={youtubeVideoId}
                isPlaying={viewModel.isPlaying}
                playbackPositionMs={viewModel.playbackPositionMs}
                serverTimestampMs={viewModel.serverTimestampMs}
                durationMs={effectiveYoutubeDurationMs}
                clockOffsetMs={clockOffsetMs}
                width={stageLayout.width}
                height={
                  stageLayout.height > 0
                    ? stageLayout.height
                    : Math.round((stageLayout.width * 9) / 16)
                }
                onPositionChange={handleYoutubePositionChange}
                onDurationDetected={handleYoutubeDurationDetected}
                onPlayerError={handleYoutubePlayerError}
              />
            </View>
          ) : viewModel.thumbnailUrl ? (
            <Image
              source={{ uri: viewModel.thumbnailUrl }}
              className="w-full h-full"
              resizeMode="cover"
            />
          ) : null}

          {/* Tap target to show/hide video controls while playing */}
          <Pressable
            className="absolute inset-0"
            onPress={() => setShowStageOverlay((prev) => !prev)}
          >
            {controlsVisible ? (
              <View className="flex-1 bg-black/45 justify-between p-3.5">
                {/* Top Stage Overlay */}
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65">
                    <View
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: syncDotColor }}
                    />
                    <Text className="text-[10px] font-bold tracking-wider text-white">
                      {viewModel.syncBadgeLabel}
                    </Text>
                  </View>

                  <View className="flex-1 items-end">
                    <Text className="text-[10px] font-bold tracking-wider text-[#C4B5FD] uppercase">
                      NOW WATCHING
                    </Text>
                    <Text
                      className="text-sm font-bold text-white text-right mt-0.5"
                      numberOfLines={2}
                    >
                      {viewModel.playerTitle}
                    </Text>
                  </View>
                </View>

                {/* Center Transport Controls (-10s, Play/Pause, +10s) */}
                {!viewModel.isEmptyRoom ? (
                  <View className="flex-row items-center justify-center gap-6">
                    <Pressable
                      className="w-11 h-11 rounded-full bg-black/50 border border-white/20 items-center justify-center"
                      hitSlop={8}
                      onPress={() => handleSeekByDelta(-SKIP_STEP_MS)}
                    >
                      <Ionicons name="play-back" size={18} color="#FFFFFF" />
                    </Pressable>
                    <Pressable
                      className="w-14 h-14 rounded-full bg-black/60 border border-white/30 items-center justify-center"
                      onPress={() => onTogglePlayPause(displayElapsedMs)}
                    >
                      <Ionicons
                        name={viewModel.isPlaying ? "pause" : "play"}
                        size={26}
                        color="#FFFFFF"
                      />
                    </Pressable>
                    <Pressable
                      className="w-11 h-11 rounded-full bg-black/50 border border-white/20 items-center justify-center"
                      hitSlop={8}
                      onPress={() => handleSeekByDelta(SKIP_STEP_MS)}
                    >
                      <Ionicons name="play-forward" size={18} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ) : (
                  <View className="items-center justify-center px-6">
                    <Text className="text-xs text-[#D4D4E8] text-center">
                      Pick a video or switch to Music to start watching together.
                    </Text>
                  </View>
                )}

                {/* Bottom Synchronized Seek Bar & Controls */}
                <View className="gap-1">
                  <SyncSeekBar
                    positionMs={activePositionMs}
                    durationMs={activeDurationMs}
                    disabled={viewModel.isEmptyRoom}
                    trackBgClassName="bg-white/25"
                    onScrubPreview={setScrubPreviewMs}
                    onSeekComplete={handleSeekComplete}
                  />

                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-3">
                      <Pressable hitSlop={8} onPress={() => onTogglePlayPause(displayElapsedMs)}>
                        <Ionicons
                          name={viewModel.isPlaying ? "pause" : "play"}
                          size={18}
                          color="#FFFFFF"
                        />
                      </Pressable>
                      <Text className="text-xs font-medium text-white">
                        {formatDuration(displayElapsedMs)}
                        {activeDurationMs > 0 ? ` / ${formatDuration(activeDurationMs)}` : ""}
                      </Text>
                    </View>

                    <View className="flex-row items-center gap-3.5">
                      <Pressable
                        className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/50"
                        onPress={onSwitchMode}
                      >
                        <Ionicons name="musical-notes-outline" size={14} color="#FFFFFF" />
                        <Text className="text-xs font-semibold text-white">Switch</Text>
                      </Pressable>
                      <Pressable hitSlop={8} onPress={() => setIsFullscreenStage((prev) => !prev)}>
                        <Ionicons
                          name={isFullscreenStage ? "contract-outline" : "expand-outline"}
                          size={18}
                          color="#FFFFFF"
                        />
                      </Pressable>
                    </View>
                  </View>
                </View>
              </View>
            ) : (
              <View className="p-3 flex-row items-start justify-between">
                <View className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55">
                  <View
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: syncDotColor }}
                  />
                  <Text className="text-[10px] font-bold tracking-wider text-white">
                    {viewModel.syncBadgeLabel}
                  </Text>
                </View>
              </View>
            )}
          </Pressable>
        </View>
      ) : (
        <View className="px-4 gap-2.5">
          {/* Music Mode Now Playing Card */}
          <View className="bg-[#161326] rounded-2xl p-3.5 border border-[#262040] gap-2">
            <View className="flex-row items-center gap-3">
              <View className="w-14 h-14 rounded-xl bg-[#241B42] overflow-hidden items-center justify-center">
                {viewModel.thumbnailUrl ? (
                  <Image
                    source={{ uri: viewModel.thumbnailUrl }}
                    className="w-full h-full"
                    resizeMode="cover"
                  />
                ) : (
                  <Ionicons name="musical-notes" size={24} color="#A78BFA" />
                )}
              </View>
              <View className="flex-1 gap-0.5">
                <View className="flex-row items-center gap-1.5">
                  <View
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: syncDotColor }}
                  />
                  <Text className="text-[10px] font-bold tracking-wider text-[#A78BFA] uppercase">
                    {viewModel.syncBadgeLabel} · NOW PLAYING
                  </Text>
                </View>
                <Text className="text-sm font-bold text-white" numberOfLines={1}>
                  {viewModel.playerTitle}
                </Text>
                <Text className="text-[11px] text-[#9E9EB8]">
                  {formatDuration(displayElapsedMs)}
                  {activeDurationMs > 0 ? ` / ${formatDuration(activeDurationMs)}` : ""}
                  {audioPlayer.isBuffering ? " · Buffering..." : ""}
                </Text>
              </View>
              <View className="flex-row items-center gap-1.5">
                <Pressable
                  className="w-8 h-8 rounded-full bg-[#221D3A] items-center justify-center"
                  hitSlop={6}
                  onPress={() => handleSeekByDelta(-SKIP_STEP_MS)}
                >
                  <Ionicons name="play-back" size={14} color="#DDD6FE" />
                </Pressable>
                <Pressable
                  className="w-10 h-10 rounded-full bg-[#7C3AED] items-center justify-center"
                  onPress={() => onTogglePlayPause(displayElapsedMs)}
                >
                  <Ionicons
                    name={viewModel.isPlaying ? "pause" : "play"}
                    size={18}
                    color="#FFFFFF"
                  />
                </Pressable>
                <Pressable
                  className="w-8 h-8 rounded-full bg-[#221D3A] items-center justify-center"
                  hitSlop={6}
                  onPress={() => handleSeekByDelta(SKIP_STEP_MS)}
                >
                  <Ionicons name="play-forward" size={14} color="#DDD6FE" />
                </Pressable>
              </View>
            </View>

            <View className="flex-row items-center gap-3">
              <View className="flex-1">
                <SyncSeekBar
                  positionMs={activePositionMs}
                  durationMs={activeDurationMs}
                  disabled={viewModel.isEmptyRoom}
                  trackBgClassName="bg-[#2A2642]"
                  onScrubPreview={setScrubPreviewMs}
                  onSeekComplete={handleSeekComplete}
                />
              </View>
              <Pressable
                className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#221D3A]"
                onPress={onSwitchMode}
              >
                <Ionicons name="logo-youtube" size={12} color="#DDD6FE" />
                <Text className="text-[11px] font-semibold text-[#DDD6FE]">Switch</Text>
              </Pressable>
            </View>
          </View>

          {/* Interactive Shared Queue Card (Music Mode ONLY — hidden in YouTube Mode) */}
          {viewModel.showSongQueue ? (
            <Pressable
              className="bg-[#13131F] rounded-2xl px-3.5 py-2.5 border border-[#222234] gap-1.5"
              onPress={() => openQueueDrawer("QUEUE")}
            >
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-row items-center gap-1.5">
                  <Text className="text-[11px] font-bold tracking-wider text-[#A78BFA] uppercase">
                    UP NEXT (SHARED QUEUE)
                  </Text>
                  <Text className="text-[11px] text-[#7B7B94]">
                    · {queue.length} {queue.length === 1 ? "track" : "tracks"}
                  </Text>
                </View>

                <View className="flex-row items-center gap-1.5">
                  {onAddSongToQueue ? (
                    <Pressable
                      className="px-2.5 py-1 rounded-lg bg-[#7C3AED] flex-row items-center gap-1"
                      hitSlop={6}
                      onPress={(evt) => {
                        evt.stopPropagation();
                        openQueueDrawer("ADD");
                      }}
                    >
                      <Ionicons name="add" size={13} color="#FFFFFF" />
                      <Text className="text-[11px] font-bold text-white">Add Song</Text>
                    </Pressable>
                  ) : null}
                  <Ionicons name="chevron-up-outline" size={16} color="#9E9EB8" />
                </View>
              </View>

              {queue.length > 0 ? (
                <View className="gap-0.5">
                  {queue.slice(0, 2).map((item, index) => (
                    <Text
                      key={`${item.id}_${index}`}
                      className="text-xs text-white"
                      numberOfLines={1}
                    >
                      {index + 1}. {item.title}
                    </Text>
                  ))}
                  {queue.length > 2 ? (
                    <Text className="text-[11px] text-[#A78BFA] font-medium">
                      +{queue.length - 2} more in queue — tap to view
                    </Text>
                  ) : null}
                </View>
              ) : (
                <Text className="text-xs text-[#8E8EA8]">
                  Queue is empty — tap + Add Song to queue tracks together.
                </Text>
              )}
            </Pressable>
          ) : null}
        </View>
      )}

      {/* Room Chat Section */}
      {!isFullscreenStage ? (
        <View className="flex-1 px-4 pt-3.5 pb-2">
          {/* Chat Header + Avatars */}
          <View className="flex-row items-center justify-between pb-2.5 border-b border-[#1D1D2C]">
            <View className="gap-0.5">
              <Text className="text-base font-bold text-white">Room chat</Text>
              <View className="flex-row items-center gap-1.5">
                <View className="w-2 h-2 rounded-full bg-[#22C55E]" />
                <Text className="text-xs text-[#8E8EA8]">{viewModel.participantCount} here</Text>
              </View>
            </View>

            <View className="flex-row items-center">
              {["Y", "M", "J"].slice(0, Math.max(1, viewModel.participantCount)).map((ltr, idx) => (
                <View
                  key={`${ltr}_${idx}`}
                  className="w-7 h-7 rounded-full items-center justify-center border-2 border-[#0B0B12]"
                  style={{
                    backgroundColor: AVATAR_COLORS[idx % AVATAR_COLORS.length],
                    marginLeft: idx === 0 ? 0 : -6,
                  }}
                >
                  <Text className="text-[11px] font-bold text-[#111827]">{ltr}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Quick Reactions Row */}
          <View className="flex-row items-center justify-between py-2.5 border-b border-[#1D1D2C]">
            <View className="flex-row items-center gap-2">
              {QUICK_REACTIONS.map((emoji) => (
                <Pressable
                  key={emoji}
                  className="w-9 h-9 rounded-full bg-[#181826] border border-[#26263A] items-center justify-center"
                  onPress={() => onSendReaction(emoji)}
                >
                  <Text className="text-base">{emoji}</Text>
                </Pressable>
              ))}
            </View>
            <Text className="text-xs text-[#7B7B94]">React together</Text>
          </View>

          {/* Messages List */}
          <ScrollView
            ref={chatScrollRef}
            className="flex-1 py-3"
            contentContainerClassName="gap-3 pb-2"
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: true })}
          >
            {messages.length === 0 ? (
              <View className="py-6 items-center gap-1">
                <Text className="text-sm font-semibold text-white">Say hi to the room</Text>
                <Text className="text-xs text-[#7B7B94] text-center">
                  Tap a reaction above or send a message below.
                </Text>
              </View>
            ) : (
              messages.map((msg) => {
                const isOwn = msg.senderId === currentUserId || msg.senderId === "You";
                const senderLabel = getSenderDisplayName(msg.senderId, currentUserId);
                const timeLabel = formatMessageTime(msg.createdAt);

                if (msg.msgType === "REACTION") {
                  return (
                    <View
                      key={msg.id}
                      className={`flex-row ${isOwn ? "justify-end" : "justify-start"}`}
                    >
                      <View className="px-3 py-1.5 rounded-full bg-[#1B1830] border border-[#2E2754] flex-row items-center gap-1.5">
                        <Text className="text-xs text-[#C4B5FD] font-semibold">{senderLabel}</Text>
                        <Text className="text-base">{msg.content}</Text>
                      </View>
                    </View>
                  );
                }

                if (isOwn) {
                  return (
                    <View key={msg.id} className="items-end gap-1">
                      <Text className="text-[11px] text-[#7B7B94]">
                        You {timeLabel ? ` ${timeLabel}` : ""}
                      </Text>
                      <View className="max-w-[80%] px-4 py-2.5 rounded-2xl rounded-br-sm bg-[#7C3AED]">
                        <Text className="text-sm text-white leading-5">{msg.content}</Text>
                      </View>
                    </View>
                  );
                }

                return (
                  <View key={msg.id} className="flex-row items-end gap-2.5">
                    <View className="w-7 h-7 rounded-full bg-[#FBBF24] items-center justify-center">
                      <Text className="text-xs font-bold text-[#111827]">
                        {senderLabel.slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <View className="flex-1 items-start gap-1">
                      <Text className="text-[11px] text-[#7B7B94]">
                        {senderLabel} {timeLabel ? ` ${timeLabel}` : ""}
                      </Text>
                      <View className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-bl-sm bg-[#1B1B2A]">
                        <Text className="text-sm text-white leading-5">{msg.content}</Text>
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          {/* Bottom Message Composer */}
          <View className="pt-1 pb-1">
            <View className="flex-row items-center bg-[#171724] border border-[#242436] rounded-full pl-3.5 pr-1.5 py-1.5 gap-2">
              <Pressable hitSlop={8} onPress={() => onSendReaction("💜")}>
                <Ionicons name="happy-outline" size={20} color="#7B7B94" />
              </Pressable>
              <TextInput
                className="flex-1 min-h-[36px] text-white text-sm"
                placeholder="Message the room..."
                placeholderTextColor="#6E6E85"
                returnKeyType="send"
                value={draftMessage}
                onChangeText={setDraftMessage}
                onSubmitEditing={handleSendPress}
              />
              <Pressable
                className={`w-9 h-9 rounded-full items-center justify-center ${
                  draftMessage.trim().length > 0 ? "bg-[#7C3AED]" : "bg-[#312554]"
                }`}
                onPress={handleSendPress}
              >
                <Ionicons name="paper-plane" size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
      {/* Shared Queue Drawer (Music Mode Only) */}
      {viewModel.showSongQueue && onSearchQueueSongs && onAddSongToQueue ? (
        <SharedQueueDrawer
          visible={isQueueDrawerOpen}
          activeTab={queueDrawerTab}
          onChangeTab={setQueueDrawerTab}
          queue={queue}
          currentUserId={currentUserId}
          onClose={() => setIsQueueDrawerOpen(false)}
          onSearchSongs={onSearchQueueSongs}
          onAddSong={onAddSongToQueue}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}
