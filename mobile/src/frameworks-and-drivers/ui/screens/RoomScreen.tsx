import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import { ChatComposer, DEFAULT_REACTION } from "../components/ChatComposer";
import { RoomChatList } from "../components/RoomChatList";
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
  onPreviousTrack?: () => void;
  onNextTrack?: () => void;
  onTrackEnded?: () => void;
  onSearchQueueSongs?: (query: string) => Promise<MediaItem[]>;
  onAddSongToQueue?: (media: MediaItem) => Promise<void>;
  onReorderQueue?: (fromIndex: number, toIndex: number) => Promise<void>;
  onSwitchMode: () => Promise<void>;
  /** Copy the invite code to the clipboard; resolves true when it was copied. */
  onCopyInviteCode: () => Promise<boolean>;
  /** Open the native share sheet with the invite code. */
  onShareInviteCode: () => Promise<void> | void;
  onSendMessage: (content: string) => void;
  onSendReaction: (emoji: string) => void;
  onRetryMessage?: (clientMessageId: string) => void;
  onLeaveRoom: () => void;
}

const KEYBOARD_GAP = 12;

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
  onPreviousTrack,
  onNextTrack,
  onTrackEnded,
  onSearchQueueSongs,
  onAddSongToQueue,
  onReorderQueue,
  onSwitchMode,
  onCopyInviteCode,
  onShareInviteCode,
  onSendMessage,
  onSendReaction,
  onRetryMessage,
  onLeaveRoom,
}: RoomScreenProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isLandscape = windowWidth > windowHeight;
  const portraitChatInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const landscapeChatInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [draftMessage, setDraftMessage] = useState("");
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [rootHeight, setRootHeight] = useState(0);
  // Root height measured while the keyboard is closed (reset when orientation changes).
  const [closedRootHeight, setClosedRootHeight] = useState(0);
  const [previousIsLandscape, setPreviousIsLandscape] = useState(isLandscape);
  const isKeyboardVisibleRef = useRef(false);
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

  if (previousIsLandscape !== isLandscape) {
    setPreviousIsLandscape(isLandscape);
    setClosedRootHeight(0);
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
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, (event) => {
      isKeyboardVisibleRef.current = true;
      setIsKeyboardVisible(true);
      setKeyboardHeight(Math.max(0, Math.round(event.endCoordinates?.height ?? 0)));
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      isKeyboardVisibleRef.current = false;
      setIsKeyboardVisible(false);
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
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

  const handleSoloAudioStartFromBeginning = useCallback(() => {
    onSeek(0);
  }, [onSeek]);

  const audioPlayer = useAudioSyncPlayer({
    enabled: viewModel.mode === "MUSIC" && !viewModel.isEmptyRoom,
    streamUrl: viewModel.streamUrl,
    isPlaying: viewModel.isPlaying,
    playbackPositionMs: viewModel.playbackPositionMs,
    serverTimestampMs: viewModel.serverTimestampMs,
    durationMs: viewModel.durationMs,
    clockOffsetMs,
    participantCount: viewModel.participantCount,
    onStartFromBeginning: handleSoloAudioStartFromBeginning,
    onTrackEnded,
  });

  const nextQueueItem = queue.length > 0 ? queue[0] : null;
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
        : `Reconnecting · ${listenerLabel}`;

  const canShareInviteCode = INVITE_CODE_PATTERN.test(viewModel.inviteCode);

  const handleRootLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    if (nextHeight <= 0) {
      return;
    }
    setRootHeight(nextHeight);
    if (!isKeyboardVisibleRef.current) {
      setClosedRootHeight(nextHeight);
    }
  }, []);

  const osResizedBy =
    keyboardHeight > 0 && closedRootHeight > 0 && rootHeight > 0
      ? Math.max(0, closedRootHeight - rootHeight)
      : 0;
  // On Android edge-to-edge, SafeAreaView omits the bottom edge while keyboardDidShow's height
  // excludes the system navigation/gesture bar inset, so add insets.bottom to clear the keyboard.
  const androidKeyboardPadding =
    Platform.OS === "android" && keyboardHeight > 0 && osResizedBy < 100
      ? keyboardHeight + insets.bottom
      : 0;
  // Same breathing room between the message bar and the keyboard on both platforms.
  const chatBottomPadding = isKeyboardVisible ? KEYBOARD_GAP : Math.max(insets.bottom, 8);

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

  // Header code chip: copy to clipboard only, then flash "Copied!".
  const handleCopyPress = useCallback(async (): Promise<void> => {
    if (!canShareInviteCode) {
      return;
    }
    const copied = await onCopyInviteCode().catch(() => false);
    if (copied) {
      triggerCopiedFeedback();
    }
  }, [canShareInviteCode, onCopyInviteCode, triggerCopiedFeedback]);

  // "Share Code" menu item: native share sheet only (no clipboard, no "Copied!" chip state).
  const handleSharePress = useCallback(async (): Promise<void> => {
    if (!canShareInviteCode || isSharing) {
      return;
    }
    setIsSharing(true);
    try {
      await onShareInviteCode();
    } catch {
      return;
    } finally {
      setIsSharing(false);
    }
  }, [canShareInviteCode, isSharing, onShareInviteCode]);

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
      className={`flex-1 ${isYoutubeLandscape ? "bg-black" : "bg-[#0A0A0A]"}`}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      // The KAV frame already starts below the SafeAreaView's top padding (frame.y = insets.top),
      // so an extra insets.top offset double-counts the notch and leaves a gap above the keyboard.
      keyboardVerticalOffset={0}
      onLayout={handleRootLayout}
      style={androidKeyboardPadding > 0 ? { paddingBottom: androidKeyboardPadding } : undefined}
    >
      {!isYoutubeLandscape ? (
        <>
          <View className="px-3 pt-1 pb-2 flex-row items-center justify-between gap-2">
            <Pressable
              className="w-10 h-10 rounded-full items-center justify-center"
              onPress={onLeaveRoom}
            >
              <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
            </Pressable>

            <View className="flex-1 items-start">
              <Text className="text-[16px] font-bold text-white" numberOfLines={1}>
                {viewModel.roomTitle}
              </Text>
              <View className="flex-row items-center gap-1.5">
                <View
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: syncDotColor }}
                />
                <Text className="text-[11px] text-[#A3A3A3]" numberOfLines={1}>
                  {headerSyncText}
                </Text>
              </View>
            </View>

            <View className="flex-row items-center gap-1.5">
              <Pressable
                testID="copy-invite-code-button"
                accessibilityRole="button"
                accessibilityLabel={
                  copiedNotice
                    ? `Invite code ${viewModel.inviteCode} copied to clipboard`
                    : `Copy invite code ${viewModel.inviteCode}`
                }
                accessibilityState={{ disabled: !canShareInviteCode }}
                disabled={!canShareInviteCode}
                className={`h-9 px-2.5 rounded-full border flex-row items-center justify-center gap-1.5 ${
                  copiedNotice
                    ? "bg-[#143326] border-[#22C55E]"
                    : canShareInviteCode
                      ? "bg-[#1A1A1A] border-[#2C2C2C] active:bg-[#262626]"
                      : "bg-[#161616] border-[#242424] opacity-50"
                }`}
                onPress={() => {
                  void handleCopyPress();
                }}
              >
                <Ionicons
                  name={copiedNotice ? "checkmark-circle" : "copy-outline"}
                  size={14}
                  color={copiedNotice ? "#4ADE80" : "#E5E5E5"}
                />
                <Text
                  className={`text-[11px] font-extrabold tracking-wider ${
                    copiedNotice ? "text-[#86EFAC]" : "text-white"
                  }`}
                >
                  {copiedNotice ? "Copied!" : viewModel.inviteCode}
                </Text>
              </Pressable>

              <Pressable
                className="w-10 h-10 rounded-full items-center justify-center"
                onPress={() => setShowMenu((prev) => !prev)}
              >
                <Ionicons name="ellipsis-horizontal" size={20} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          {showMenu ? (
            <View
              pointerEvents="box-none"
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 50,
                elevation: 20,
              }}
            >
              <Pressable
                style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
                onPress={() => setShowMenu(false)}
              />
              <View
                style={{ position: "absolute", top: 50, right: 14, width: 188 }}
                className="p-1.5 rounded-2xl bg-[#161616] border border-[#262626] gap-1"
              >
                <Pressable
                  className="min-h-[40px] px-3 rounded-xl flex-row items-center gap-2.5 active:bg-[#242424]"
                  disabled={!canShareInviteCode || isSharing}
                  onPress={() => {
                    setShowMenu(false);
                    void handleSharePress();
                  }}
                >
                  <Ionicons name="share-outline" size={16} color="#E5E5E5" />
                  <Text className="text-xs font-semibold text-white">Share Code</Text>
                </Pressable>
                <Pressable
                  className="min-h-[40px] px-3 rounded-xl flex-row items-center gap-2.5 active:bg-[#242424]"
                  disabled={!canSwitchMode}
                  onPress={() => {
                    setShowMenu(false);
                    void handleSwitchMode();
                  }}
                >
                  <Ionicons
                    name={viewModel.mode === "MUSIC" ? "logo-youtube" : "musical-notes-outline"}
                    size={16}
                    color="#FFFFFF"
                  />
                  <Text className="text-xs font-semibold text-white">
                    {isSwitchingMode
                      ? "Switching..."
                      : viewModel.mode === "MUSIC"
                        ? "YouTube Mode"
                        : "Music Mode"}
                  </Text>
                </Pressable>
                <View className="h-[1px] bg-[#242424] mx-2" />
                <Pressable
                  className="min-h-[40px] px-3 rounded-xl flex-row items-center gap-2.5 active:bg-[#311722]"
                  onPress={() => {
                    setShowMenu(false);
                    onLeaveRoom();
                  }}
                >
                  <Ionicons name="exit-outline" size={16} color="#FCA5A5" />
                  <Text className="text-xs font-semibold text-[#FCA5A5]">Leave Room</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </>
      ) : null}

      {viewModel.isLoadingSync ? (
        <View
          testID="room-sync-skeleton"
          className="aspect-video w-full items-center justify-center bg-black"
        >
          <ActivityIndicator size="small" color="#FF6B4A" />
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
              <View className="w-full h-full items-center justify-center px-6 bg-[#141414]">
                <Text className="text-xs text-[#A3A3A3] text-center">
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
                className="min-w-[44px] min-h-[44px] px-4 rounded-full bg-[#FF6B4A] flex-row items-center justify-center gap-1.5"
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
              className="flex-1 bg-[#0A0A0A] px-4 pt-2 pb-2"
            >
              <View className="flex-row items-center justify-between pb-2 border-b border-[#1F1F1F]">
                <View className="flex-row items-center gap-2">
                  <Pressable
                    testID="close-landscape-chat-overlay"
                    className="min-w-[44px] min-h-[44px] px-3 rounded-full bg-[#1A1A1A] border border-[#2C2C2C] flex-row items-center justify-center gap-1.5"
                    onPress={() => setLandscapeChatOverlayOpen(false)}
                  >
                    <Ionicons name="videocam-outline" size={16} color="#E5E5E5" />
                    <Text className="text-xs font-bold text-white">Back to Video</Text>
                  </Pressable>
                  <View>
                    <Text className="text-sm font-bold text-white">Watch Party Chat</Text>
                    <Text className="text-[11px] text-[#A3A3A3]">
                      {viewModel.participantCount} here · Video hidden
                    </Text>
                  </View>
                </View>

                <Pressable
                  testID="exit-landscape-button"
                  accessibilityRole="button"
                  accessibilityLabel="Exit Landscape"
                  className="min-w-[44px] min-h-[44px] px-3 rounded-full bg-[#161616] border border-white/15 flex-row items-center justify-center gap-1.5"
                  onPress={() => {
                    void handleExitLandscape();
                  }}
                >
                  <Ionicons name="contract-outline" size={16} color="#FFFFFF" />
                  <Text className="text-xs font-semibold text-white">Portrait</Text>
                </Pressable>
              </View>

              <RoomChatList
                messages={messages}
                currentUserId={currentUserId}
                isOffline={viewModel.isConnectionLost}
                compact
                emptySubtitle="Video is hidden while typing in landscape."
                onRetryMessage={onRetryMessage}
              />

              <View className="pt-1">
                <ChatComposer
                  inputRef={landscapeChatInputRef}
                  testID="landscape-chat-input"
                  placeholder="Message the watch party..."
                  value={draftMessage}
                  onChangeText={setDraftMessage}
                  onSend={handleSendPress}
                  onSendReaction={onSendReaction}
                />
              </View>
            </View>
          ) : null}

          {!isYoutubeLandscape ? (
            <View className="px-4 pt-2.5 pb-1 flex-row items-center gap-3">
              <View className="flex-1 gap-0.5">
                <Text className="text-[15px] font-semibold text-white" numberOfLines={1}>
                  {viewModel.playerTitle}
                </Text>
                {youtubeError ? (
                  <Text className="text-xs text-[#FCA5A5]" numberOfLines={1}>
                    Playback error ({youtubeError})
                  </Text>
                ) : null}
              </View>
              <Pressable
                testID="enter-landscape-button"
                accessibilityRole="button"
                accessibilityLabel="Enter Landscape"
                className="w-11 h-11 rounded-full bg-[#1A1A1A] border border-[#2C2C2C] items-center justify-center active:bg-[#262626]"
                hitSlop={4}
                onPress={handleEnterLandscape}
              >
                <Ionicons name="expand-outline" size={20} color="#F5F5F5" />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : (
        <View className="px-4">
          <View className="bg-[#141414] rounded-2xl px-3.5 pt-3.5 pb-2 gap-3">
            <View className="flex-row items-center gap-3">
              <View className="w-14 h-14 rounded-xl bg-[#1F1F1F] overflow-hidden items-center justify-center">
                {viewModel.thumbnailUrl ? (
                  <Image
                    source={{ uri: viewModel.thumbnailUrl }}
                    className="w-full h-full"
                    resizeMode="cover"
                  />
                ) : (
                  <Ionicons name="musical-notes" size={22} color="#737373" />
                )}
              </View>
              <View className="flex-1 gap-0.5">
                <Text className="text-[15px] font-semibold text-white" numberOfLines={2}>
                  {viewModel.playerTitle}
                </Text>
                <Text className="text-xs text-[#8A8A8A]">
                  {formatDuration(displayElapsedMs)}
                  {activeDurationMs > 0 ? ` / ${formatDuration(activeDurationMs)}` : ""}
                  {audioPlayer.isLoading ? " · Loading..." : ""}
                </Text>
              </View>
            </View>

            <SyncSeekBar
              positionMs={activePositionMs}
              durationMs={activeDurationMs}
              disabled={viewModel.isEmptyRoom}
              trackBgClassName="bg-[#262626]"
              onScrubPreview={setScrubPreviewMs}
              onSeekComplete={handleSeekComplete}
            />

            <View className="flex-row items-center justify-center gap-8">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous track"
                className="w-10 h-10 items-center justify-center active:opacity-60"
                hitSlop={6}
                disabled={viewModel.isEmptyRoom}
                onPress={() => {
                  setScrubPreviewMs(null);
                  onPreviousTrack?.();
                }}
              >
                <Ionicons name="play-skip-back" size={20} color="#A3A3A3" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={viewModel.isPlaying ? "Pause" : "Play"}
                className="w-12 h-12 rounded-full bg-[#FF6B4A] items-center justify-center active:opacity-90"
                disabled={viewModel.isEmptyRoom}
                onPress={() => onTogglePlayPause(displayElapsedMs)}
              >
                <Ionicons
                  name={viewModel.isPlaying ? "pause" : "play"}
                  size={22}
                  color="#0A0A0A"
                  style={viewModel.isPlaying ? undefined : { marginLeft: 2 }}
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next track"
                className="w-10 h-10 items-center justify-center active:opacity-60"
                hitSlop={6}
                disabled={viewModel.isEmptyRoom}
                onPress={() => {
                  setScrubPreviewMs(null);
                  onNextTrack?.();
                }}
              >
                <Ionicons name="play-skip-forward" size={20} color="#A3A3A3" />
              </Pressable>
            </View>

            {viewModel.showSongQueue && !isKeyboardVisible ? (
              <Pressable
                testID="up-next-row"
                accessibilityRole="button"
                accessibilityLabel={
                  nextQueueItem
                    ? `Up next: ${nextQueueItem.title}. Open queue`
                    : "Queue is empty. Add a song"
                }
                className="-mx-3.5 px-3.5 min-h-[40px] border-t border-[#222222] flex-row items-center gap-2 active:opacity-70"
                onPress={() => openQueueDrawer(nextQueueItem ? "QUEUE" : "ADD")}
              >
                <Ionicons name="list" size={15} color="#737373" />
                <Text className="text-xs text-[#737373]">Up next</Text>
                {nextQueueItem ? (
                  <>
                    <Text className="flex-1 text-xs font-medium text-[#D4D4D4]" numberOfLines={1}>
                      {nextQueueItem.title}
                    </Text>
                    {queue.length > 1 ? (
                      <Text className="text-xs text-[#737373]">+{queue.length - 1}</Text>
                    ) : null}
                    <Ionicons name="chevron-forward" size={14} color="#737373" />
                  </>
                ) : (
                  <>
                    <Text className="flex-1 text-xs text-[#525252]" numberOfLines={1}>
                      Nothing queued
                    </Text>
                    <Ionicons name="add" size={14} color="#FF6B4A" />
                    <Text className="text-xs font-semibold text-[#FF6B4A]">Add song</Text>
                  </>
                )}
              </Pressable>
            ) : null}
          </View>
        </View>
      )}

      {!isYoutubeLandscape ? (
        <View
          className="flex-1 px-4 mt-2 border-t border-[#1A1A1A]"
          style={{ paddingBottom: chatBottomPadding }}
        >
          <RoomChatList
            messages={messages}
            currentUserId={currentUserId}
            isOffline={viewModel.isConnectionLost}
            emptySubtitle={`Send a message, or tap ${DEFAULT_REACTION} to react.`}
            onRetryMessage={onRetryMessage}
          />

          <View className="pt-1 pb-1">
            <ChatComposer
              inputRef={portraitChatInputRef}
              testID="room-chat-input"
              placeholder="Message the room..."
              value={draftMessage}
              onChangeText={setDraftMessage}
              onSend={handleSendPress}
              onSendReaction={onSendReaction}
            />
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
