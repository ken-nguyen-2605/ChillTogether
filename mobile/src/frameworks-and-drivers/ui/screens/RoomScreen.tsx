import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ScreenOrientation from "expo-screen-orientation";
import {
  INVITE_CODE_PATTERN,
  type ChatMessage,
  type MediaItem,
  type QueueItem,
  type YoutubeLandscapeChatOption,
} from "@enterprise/entities";
import type {
  RoomViewModel,
  YoutubeChatLayoutBehavior,
} from "@interface/presenters/room.presenter";
import { extractYoutubeVideoId } from "../../media/media-url-utils";
import { useAudioSyncPlayer } from "../../media/useAudioSyncPlayer";
import { YoutubeSyncPlayer } from "../../media/YoutubeSyncPlayer";
import { formatDuration } from "../components/MediaDiscoverySections";
import { SharedQueueDrawer, type QueueDrawerTab } from "../components/SharedQueueDrawer";
import { SyncSeekBar } from "../components/SyncSeekBar";

export interface RoomScreenProps {
  viewModel: RoomViewModel;
  messages: ChatMessage[];
  queue?: QueueItem[];
  currentUserId?: string;
  clockOffsetMs?: number;
  youtubeChatOption?: YoutubeLandscapeChatOption;
  onResolveLandscapeYoutubeChatTap?: (
    isLandscape: boolean,
    preference: YoutubeLandscapeChatOption,
  ) => YoutubeChatLayoutBehavior;
  onTogglePlayPause: (currentPositionMs: number) => void;
  onSetPlayState?: (isPlaying: boolean, currentPositionMs: number) => void;
  onSeek: (targetPositionMs: number) => void;
  onSearchQueueSongs?: (query: string) => Promise<MediaItem[]>;
  onAddSongToQueue?: (media: MediaItem) => Promise<void>;
  onReorderQueue?: (fromIndex: number, toIndex: number) => Promise<void>;
  onSwitchMode: () => Promise<void>;
  onShareInviteCode: (onCopied?: () => void) => Promise<void> | void;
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
  youtubeChatOption = "OPTION_A_HIDE_VIDEO",
  onResolveLandscapeYoutubeChatTap,
  onTogglePlayPause,
  onSetPlayState,
  onSeek,
  onSearchQueueSongs,
  onAddSongToQueue,
  onReorderQueue,
  onSwitchMode,
  onShareInviteCode,
  onSendMessage,
  onSendReaction,
  onRetrySync,
  onLeaveRoom,
}: RoomScreenProps): React.JSX.Element {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isLandscape = windowWidth > windowHeight;
  const chatScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const portraitChatInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const landscapeChatInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [draftMessage, setDraftMessage] = useState("");
  const [showMenu, setShowMenu] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const [landscapeChatOverlayOpen, setLandscapeChatOverlayOpen] = useState(false);
  const [stageLayout, setStageLayout] = useState({ width: 0, height: 0 });
  const [youtubeErrorState, setYoutubeErrorState] = useState<{
    videoId: string | null;
    message: string;
  } | null>(null);
  const [scrubPreviewMs, setScrubPreviewMs] = useState<number | null>(null);
  const [isQueueDrawerOpen, setIsQueueDrawerOpen] = useState(false);
  const [queueDrawerTab, setQueueDrawerTab] = useState<QueueDrawerTab>("QUEUE");
  const [previousMode, setPreviousMode] = useState(viewModel.mode);

  if (previousMode !== viewModel.mode) {
    setPreviousMode(viewModel.mode);
    setIsQueueDrawerOpen(false);
    setLandscapeChatOverlayOpen(false);
    setScrubPreviewMs(null);
    setYoutubeErrorState(null);
  }

  const isYoutubeLandscape =
    isLandscape && viewModel.mode === "YOUTUBE" && !viewModel.isLoadingSync;
  const showLandscapeChatOverlay = landscapeChatOverlayOpen && isYoutubeLandscape;
  const canSwitchMode = viewModel.connectionStatus === "CONNECTED" && !isSwitchingMode;

  useEffect(() => {
    if (viewModel.mode === "MUSIC") {
      void ScreenOrientation.unlockAsync().catch(() => {});
    }
  }, [viewModel.mode]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
      }
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
      }
      void ScreenOrientation.unlockAsync().catch(() => {});
    };
  }, []);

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

  const handleYoutubePlayStateChange = useCallback(
    (nextPlaying: boolean, positionMs: number) => {
      if (onSetPlayState) {
        onSetPlayState(nextPlaying, positionMs);
        return;
      }
      if (nextPlaying !== viewModel.isPlaying) {
        onTogglePlayPause(positionMs);
      }
    },
    [onSetPlayState, onTogglePlayPause, viewModel.isPlaying],
  );

  const handleYoutubePlayerError = useCallback(
    (message: string) => {
      setYoutubeErrorState({ videoId: youtubeVideoId, message });
    },
    [youtubeVideoId],
  );

  const audioPlayer = useAudioSyncPlayer({
    enabled: viewModel.mode === "MUSIC" && !viewModel.isEmptyRoom,
    streamUrl: viewModel.streamUrl,
    isPlaying: viewModel.isPlaying,
    playbackPositionMs: viewModel.playbackPositionMs,
    serverTimestampMs: viewModel.serverTimestampMs,
    durationMs: viewModel.durationMs,
    clockOffsetMs,
  });

  const activeDurationMs = audioPlayer.durationMs;
  const activePositionMs = audioPlayer.positionMs;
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

  const canShareInviteCode = INVITE_CODE_PATTERN.test(viewModel.inviteCode);

  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width <= 2 || height <= 2) {
      return;
    }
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

  const triggerCopiedFeedback = useCallback(() => {
    setCopiedNotice(true);
    if (copiedTimerRef.current) {
      clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = setTimeout(() => {
      setCopiedNotice(false);
      copiedTimerRef.current = null;
    }, 2500);
  }, []);

  const handleSharePress = useCallback(async (): Promise<void> => {
    if (!canShareInviteCode || isSharing) {
      return;
    }
    setIsSharing(true);
    try {
      await onShareInviteCode(triggerCopiedFeedback);
    } catch {
      return;
    } finally {
      setIsSharing(false);
    }
  }, [canShareInviteCode, isSharing, onShareInviteCode, triggerCopiedFeedback]);

  async function handleSwitchMode(): Promise<void> {
    if (!canSwitchMode) {
      return;
    }
    setIsSwitchingMode(true);
    try {
      await onSwitchMode();
    } catch (err) {
      Alert.alert(
        "Couldn't switch modes",
        err instanceof Error ? err.message : "Please try again.",
      );
    } finally {
      setIsSwitchingMode(false);
    }
  }

  function handleSendPress(): void {
    const trimmed = draftMessage.trim();
    if (!trimmed) {
      return;
    }
    setDraftMessage("");
    onSendMessage(trimmed);
  }

  const handleEnterLandscape = useCallback((): void => {
    Keyboard.dismiss();
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
  }, []);

  const handleExitLandscape = useCallback(async (): Promise<void> => {
    setLandscapeChatOverlayOpen(false);
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(
      () => {},
    );
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
    }
    focusTimerRef.current = setTimeout(() => {
      void ScreenOrientation.unlockAsync().catch(() => {});
      focusTimerRef.current = null;
    }, 400);
  }, []);

  const handleLandscapeChatTap = useCallback(async (): Promise<void> => {
    const effectiveOption: YoutubeLandscapeChatOption = isLandscape
      ? "OPTION_A_HIDE_VIDEO"
      : youtubeChatOption;
    const behavior: YoutubeChatLayoutBehavior = onResolveLandscapeYoutubeChatTap
      ? onResolveLandscapeYoutubeChatTap(isLandscape, effectiveOption)
      : {
          shouldRotateToPortrait: false,
          showHorizontalOverlayHidingVideo: isLandscape,
          focusKeyboardImmediately: true,
        };

    if (behavior.showHorizontalOverlayHidingVideo) {
      setLandscapeChatOverlayOpen(true);
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
      }
      focusTimerRef.current = setTimeout(() => {
        landscapeChatInputRef.current?.focus();
        focusTimerRef.current = null;
      }, 120);
      return;
    }

    if (behavior.focusKeyboardImmediately) {
      portraitChatInputRef.current?.focus();
    }
  }, [isLandscape, onResolveLandscapeYoutubeChatTap, youtubeChatOption]);

  const playerWidth = stageLayout.width > 0 ? stageLayout.width : windowWidth;
  const playerHeight = isYoutubeLandscape
    ? stageLayout.height > 0
      ? stageLayout.height
      : windowHeight
    : stageLayout.height > 0
      ? stageLayout.height
      : Math.round((playerWidth * 9) / 16);

  return (
    <KeyboardAvoidingView
      className={`flex-1 ${isYoutubeLandscape ? "bg-black" : "bg-[#0B0B12]"}`}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      {!isYoutubeLandscape ? (
        <>
          <View className="px-4 pt-2 pb-3 gap-2">
            <View className="flex-row items-center justify-between">
              <Pressable
                className="min-w-[44px] min-h-[44px] rounded-full items-center justify-center"
                onPress={onLeaveRoom}
              >
                <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
              </Pressable>

              <View className="flex-1 items-center px-2">
                <Text className="text-[17px] font-bold text-white" numberOfLines={1}>
                  {viewModel.roomTitle}
                </Text>
                <View className="flex-row items-center gap-1.5 mt-0.5">
                  <View
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: syncDotColor }}
                  />
                  <Text className="text-xs text-[#9E9EB8]">{headerSyncText}</Text>
                </View>
              </View>

              <Pressable
                className="min-w-[44px] min-h-[44px] rounded-full items-center justify-center"
                onPress={() => setShowMenu((prev) => !prev)}
              >
                <Ionicons name="ellipsis-horizontal" size={20} color="#FFFFFF" />
              </Pressable>
            </View>

            <View className="items-center">
              <Pressable
                testID="share-invite-code-button"
                accessibilityRole="button"
                accessibilityLabel={
                  copiedNotice
                    ? `Invite code ${viewModel.inviteCode} copied to clipboard`
                    : `Share Invite Code ${viewModel.inviteCode}`
                }
                accessibilityState={{ disabled: !canShareInviteCode || isSharing }}
                disabled={!canShareInviteCode || isSharing}
                className={`min-w-[44px] min-h-[44px] px-4 rounded-full border flex-row items-center justify-center gap-2 ${
                  copiedNotice
                    ? "bg-[#143326] border-[#22C55E]"
                    : canShareInviteCode
                      ? "bg-[#1C192E] border-[#3B2F6B] active:bg-[#272145]"
                      : "bg-[#161624] border-[#26263A] opacity-50"
                }`}
                onPress={() => {
                  void handleSharePress();
                }}
              >
                <Ionicons
                  name={copiedNotice ? "checkmark-circle" : "share-outline"}
                  size={16}
                  color={copiedNotice ? "#4ADE80" : "#C4B5FD"}
                />
                <Text
                  className={`text-xs font-bold ${
                    copiedNotice ? "text-[#86EFAC]" : "text-[#E9D5FF]"
                  }`}
                >
                  {copiedNotice ? "Copied!" : "Share Invite Code"}
                </Text>
                <View className="px-2 py-0.5 rounded-full bg-[#110E1F] border border-[#2D264B]">
                  <Text className="text-[11px] font-extrabold tracking-wider text-[#C4B5FD]">
                    {viewModel.inviteCode}
                  </Text>
                </View>
              </Pressable>
            </View>
          </View>

          {showMenu ? (
            <View className="mx-4 mb-2.5 p-2 rounded-2xl bg-[#161624] border border-[#26263A] flex-row items-center justify-between gap-2">
              <Pressable
                className="flex-1 min-w-[44px] min-h-[44px] py-2 px-3 rounded-xl bg-[#211B38] items-center justify-center"
                disabled={!canShareInviteCode || isSharing}
                onPress={() => {
                  setShowMenu(false);
                  void handleSharePress();
                }}
              >
                <Text className="text-xs font-semibold text-[#DDD6FE]">Share Code</Text>
              </Pressable>
              <Pressable
                className="flex-1 min-w-[44px] min-h-[44px] py-2 px-3 rounded-xl bg-[#1F1F30] items-center justify-center"
                disabled={!canSwitchMode}
                onPress={() => {
                  setShowMenu(false);
                  void handleSwitchMode();
                }}
              >
                <Text className="text-xs font-semibold text-white">
                  {isSwitchingMode
                    ? "Switching..."
                    : viewModel.mode === "MUSIC"
                      ? "YouTube Mode"
                      : "Music Mode"}
                </Text>
              </Pressable>
              <Pressable
                className="min-w-[44px] min-h-[44px] py-2 px-3 rounded-xl bg-[#311722] items-center justify-center"
                onPress={() => {
                  setShowMenu(false);
                  onLeaveRoom();
                }}
              >
                <Text className="text-xs font-semibold text-[#FCA5A5]">Leave</Text>
              </Pressable>
            </View>
          ) : null}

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
        </>
      ) : null}

      {viewModel.isLoadingSync ? (
        <View className="px-4">
          <View
            testID="room-sync-skeleton"
            className="bg-[#161326] rounded-2xl p-4 border border-[#262040] gap-3"
          >
            <View className="flex-row items-center gap-2.5">
              <ActivityIndicator size="small" color="#A78BFA" />
              <View className="flex-1 gap-0.5">
                <Text className="text-sm font-bold text-white">Syncing clock with host...</Text>
                <Text className="text-xs text-[#9E9EB8]">
                  Aligning playback to host timestamp...
                </Text>
              </View>
            </View>
            <View className="flex-row items-center gap-3">
              <View className="w-14 h-14 rounded-xl bg-[#241B42]" />
              <View className="flex-1 gap-2">
                <View className="h-3 w-4/5 rounded-full bg-[#241B42]" />
                <View className="h-2.5 w-1/2 rounded-full bg-[#1E1738]" />
              </View>
            </View>
            <View className="h-2 w-full rounded-full bg-[#2A2642]" />
          </View>
        </View>
      ) : viewModel.mode === "YOUTUBE" ? (
        <View className={isYoutubeLandscape ? "flex-1 bg-black relative" : undefined}>
          <View
            className={
              isYoutubeLandscape
                ? "flex-1 w-full bg-black overflow-hidden"
                : "aspect-video w-full bg-black overflow-hidden"
            }
            style={
              showLandscapeChatOverlay
                ? { position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }
                : undefined
            }
            onLayout={handleStageLayout}
          >
            {youtubeVideoId && !youtubeError && !viewModel.isEmptyRoom && playerWidth > 0 ? (
              <YoutubeSyncPlayer
                videoId={youtubeVideoId}
                isPlaying={viewModel.isPlaying}
                playbackPositionMs={viewModel.playbackPositionMs}
                serverTimestampMs={viewModel.serverTimestampMs}
                durationMs={viewModel.durationMs}
                clockOffsetMs={clockOffsetMs}
                width={playerWidth}
                height={playerHeight}
                onUserPlayStateChange={handleYoutubePlayStateChange}
                onUserSeek={onSeek}
                onPlayerError={handleYoutubePlayerError}
              />
            ) : viewModel.thumbnailUrl ? (
              <Image
                source={{ uri: viewModel.thumbnailUrl }}
                className="w-full h-full"
                resizeMode={isYoutubeLandscape ? "contain" : "cover"}
              />
            ) : (
              <View className="w-full h-full items-center justify-center px-6 bg-[#151226]">
                <Text className="text-xs text-[#D4D4E8] text-center">
                  Pick a video or switch to Music to start watching together.
                </Text>
              </View>
            )}
          </View>

          {isYoutubeLandscape && !showLandscapeChatOverlay ? (
            <View
              pointerEvents="box-none"
              style={{
                position: "absolute",
                top: 12,
                left: 16,
                right: 16,
                zIndex: 30,
                elevation: 12,
              }}
              className="flex-row items-center justify-between"
            >
              <Pressable
                testID="exit-landscape-button"
                accessibilityRole="button"
                accessibilityLabel="Exit Landscape"
                className="min-w-[44px] min-h-[44px] px-3 rounded-full bg-black/75 border border-white/15 flex-row items-center justify-center gap-1.5"
                onPress={() => {
                  void handleExitLandscape();
                }}
              >
                <Ionicons name="contract-outline" size={18} color="#FFFFFF" />
                <Text className="text-xs font-semibold text-white">Portrait</Text>
              </Pressable>

              <Pressable
                testID="landscape-youtube-chat-button"
                accessibilityRole="button"
                accessibilityLabel="Open Watch Party Chat"
                className="min-w-[44px] min-h-[44px] px-4 rounded-full bg-[#7C3AED] flex-row items-center justify-center gap-1.5"
                onPress={() => {
                  void handleLandscapeChatTap();
                }}
              >
                <Ionicons name="chatbubble-ellipses" size={16} color="#FFFFFF" />
                <Text className="text-xs font-bold text-white">Chat</Text>
              </Pressable>
            </View>
          ) : null}

          {showLandscapeChatOverlay ? (
            <View
              testID="landscape-youtube-chat-overlay"
              className="flex-1 bg-[#0B0B12] px-4 pt-2 pb-2"
            >
              <View className="flex-row items-center justify-between pb-2 border-b border-[#1D1D2C]">
                <View className="flex-row items-center gap-2">
                  <Pressable
                    testID="close-landscape-chat-overlay"
                    className="min-w-[44px] min-h-[44px] px-3 rounded-full bg-[#1C192E] border border-[#3B2F6B] flex-row items-center justify-center gap-1.5"
                    onPress={() => setLandscapeChatOverlayOpen(false)}
                  >
                    <Ionicons name="videocam-outline" size={16} color="#C4B5FD" />
                    <Text className="text-xs font-bold text-[#E9D5FF]">Back to Video</Text>
                  </Pressable>
                  <View>
                    <Text className="text-sm font-bold text-white">Watch Party Chat</Text>
                    <Text className="text-[11px] text-[#8E8EA8]">
                      {viewModel.participantCount} here · Video hidden
                    </Text>
                  </View>
                </View>

                <Pressable
                  testID="exit-landscape-button"
                  accessibilityRole="button"
                  accessibilityLabel="Exit Landscape"
                  className="min-w-[44px] min-h-[44px] px-3 rounded-full bg-[#161624] border border-white/15 flex-row items-center justify-center gap-1.5"
                  onPress={() => {
                    void handleExitLandscape();
                  }}
                >
                  <Ionicons name="contract-outline" size={16} color="#FFFFFF" />
                  <Text className="text-xs font-semibold text-white">Portrait</Text>
                </Pressable>
              </View>

              <View className="flex-row items-center justify-between py-2 border-b border-[#1D1D2C]">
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
                <Text className="text-xs text-[#7B7B94]">Horizontal Chat</Text>
              </View>

              <ScrollView
                ref={chatScrollRef}
                className="flex-1 py-2"
                contentContainerClassName="gap-2.5 pb-2"
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: true })}
              >
                {messages.length === 0 ? (
                  <View className="py-4 items-center gap-1">
                    <Text className="text-sm font-semibold text-white">Say hi to the room</Text>
                    <Text className="text-xs text-[#7B7B94]">
                      Video is hidden while typing in landscape.
                    </Text>
                  </View>
                ) : (
                  messages.map((msg) => {
                    const isOwn = msg.senderId === currentUserId || msg.senderId === "You";
                    const senderLabel = getSenderDisplayName(msg.senderId, currentUserId);
                    return (
                      <View
                        key={msg.id}
                        className={`flex-row ${isOwn ? "justify-end" : "justify-start"}`}
                      >
                        <View
                          className={`max-w-[75%] px-3.5 py-2 rounded-2xl ${
                            isOwn ? "bg-[#7C3AED]" : "bg-[#1B1B2A]"
                          }`}
                        >
                          <Text className="text-[11px] text-[#D4D4E8] font-semibold">
                            {senderLabel}
                          </Text>
                          <Text className="text-sm text-white">{msg.content}</Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </ScrollView>

              <View className="pt-1">
                <View className="flex-row items-center bg-[#171724] border border-[#242436] rounded-full pl-3.5 pr-1.5 py-1.5 gap-2">
                  <TextInput
                    ref={landscapeChatInputRef}
                    testID="landscape-chat-input"
                    className="flex-1 min-h-[36px] text-white text-sm"
                    placeholder="Message the watch party..."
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

          {!isYoutubeLandscape ? (
            <View className="px-4 pt-2.5">
              <View className="bg-[#161326] rounded-2xl px-3.5 py-2.5 border border-[#262040] flex-row items-center justify-between gap-2">
                <View className="flex-1 gap-0.5">
                  <View className="flex-row items-center gap-1.5">
                    <View
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: syncDotColor }}
                    />
                    <Text className="text-[10px] font-bold tracking-wider text-[#A78BFA] uppercase">
                      {viewModel.syncBadgeLabel} · WATCH PARTY
                    </Text>
                  </View>
                  <Text className="text-sm font-bold text-white" numberOfLines={1}>
                    {youtubeError ? `Playback error (${youtubeError})` : viewModel.playerTitle}
                  </Text>
                </View>

                <View className="flex-row items-center gap-1.5">
                  <Pressable
                    testID="enter-landscape-button"
                    accessibilityRole="button"
                    accessibilityLabel="Enter Landscape"
                    className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#221D3A] flex-row items-center justify-center gap-1"
                    onPress={handleEnterLandscape}
                  >
                    <Ionicons name="expand-outline" size={14} color="#DDD6FE" />
                  </Pressable>
                  <Pressable
                    className="min-h-[36px] flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#221D3A]"
                    disabled={!canSwitchMode}
                    onPress={() => {
                      void handleSwitchMode();
                    }}
                  >
                    <Ionicons name="musical-notes-outline" size={14} color="#DDD6FE" />
                    <Text className="text-xs font-semibold text-[#DDD6FE]">
                      {isSwitchingMode ? "Switching..." : "Switch"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ) : null}
        </View>
      ) : (
        <View className="px-4 gap-2.5">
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
                  disabled={viewModel.isEmptyRoom}
                  onPress={() => handleSeekByDelta(-SKIP_STEP_MS)}
                >
                  <Ionicons name="play-back" size={14} color="#DDD6FE" />
                </Pressable>
                <Pressable
                  className="w-10 h-10 rounded-full bg-[#7C3AED] items-center justify-center"
                  disabled={viewModel.isEmptyRoom}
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
                  disabled={viewModel.isEmptyRoom}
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
                disabled={!canSwitchMode}
                onPress={() => {
                  void handleSwitchMode();
                }}
              >
                <Ionicons name="logo-youtube" size={12} color="#DDD6FE" />
                <Text className="text-[11px] font-semibold text-[#DDD6FE]">
                  {isSwitchingMode ? "Switching..." : "Switch"}
                </Text>
              </Pressable>
            </View>
          </View>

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

      {!isYoutubeLandscape ? (
        <View className="flex-1 px-4 pt-3.5 pb-2">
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

          <View className="pt-1 pb-1">
            <View className="flex-row items-center bg-[#171724] border border-[#242436] rounded-full pl-3.5 pr-1.5 py-1.5 gap-2">
              <Pressable hitSlop={8} onPress={() => onSendReaction("💜")}>
                <Ionicons name="happy-outline" size={20} color="#7B7B94" />
              </Pressable>
              <TextInput
                ref={portraitChatInputRef}
                testID="room-chat-input"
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
          onReorderQueue={onReorderQueue}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}
