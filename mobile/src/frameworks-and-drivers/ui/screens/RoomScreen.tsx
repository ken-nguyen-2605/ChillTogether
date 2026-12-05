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
import { useFullscreenOrientation } from "../hooks/useFullscreenOrientation";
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
const LANDSCAPE_RAIL_WIDTH = 64;
const MIN_LANDSCAPE_VIDEO_WIDTH = 240;
const MIN_YOUTUBE_PLAYER_SIZE = 200;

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
  // Zoom in/out buttons + respect for the phone's own rotation lock (see hook docs).
  const fullscreenOrientation = useFullscreenOrientation(viewModel.mode === "YOUTUBE", isLandscape);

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

  const handleExitLandscape = useCallback(async (): Promise<void> => {
    Keyboard.dismiss();
    setLandscapeChatOverlayOpen(false);
    fullscreenOrientation.exitLandscape();
  }, [fullscreenOrientation]);

  const handleEnterLandscape = useCallback((): void => {
    Keyboard.dismiss();
    fullscreenOrientation.enterLandscape();
  }, [fullscreenOrientation]);

  const handleLandscapeChatTap = useCallback(async (): Promise<void> => {
    // Tapping Chat again closes the side panel.
    if (landscapeChatOverlayOpen) {
      Keyboard.dismiss();
      setLandscapeChatOverlayOpen(false);
      return;
    }

    const behavior: YoutubeChatLayoutBehavior = onResolveLandscapeYoutubeChatTap
      ? onResolveLandscapeYoutubeChatTap(isLandscape, youtubeChatOption)
      : {
          shouldRotateToPortrait: false,
          showSideChatPanel: isLandscape,
          focusKeyboardImmediately: !isLandscape,
        };

    if (behavior.shouldRotateToPortrait) {
      await handleExitLandscape();
      if (behavior.focusKeyboardImmediately) {
        if (focusTimerRef.current) {
          clearTimeout(focusTimerRef.current);
        }
        focusTimerRef.current = setTimeout(() => {
          portraitChatInputRef.current?.focus();
          focusTimerRef.current = null;
        }, 450);
      }
      return;
    }

    if (behavior.showSideChatPanel) {
      setLandscapeChatOverlayOpen(true);
      if (behavior.focusKeyboardImmediately) {
        if (focusTimerRef.current) {
          clearTimeout(focusTimerRef.current);
        }
        focusTimerRef.current = setTimeout(() => {
          landscapeChatInputRef.current?.focus();
          focusTimerRef.current = null;
        }, 120);
      }
      return;
    }

    if (behavior.focusKeyboardImmediately) {
      portraitChatInputRef.current?.focus();
    }
  }, [
    handleExitLandscape,
    isLandscape,
    landscapeChatOverlayOpen,
    onResolveLandscapeYoutubeChatTap,
    youtubeChatOption,
  ]);

  const stageWidth = stageLayout.width > 0 ? stageLayout.width : windowWidth;
  const stageHeight =
    stageLayout.height > 0
      ? stageLayout.height
      : isYoutubeLandscape
        ? windowHeight
        : Math.round((stageWidth * 9) / 16);
  // Landscape: size the player to the video's 16:9 box and pin it to the top of the stage, so
  // opening chat / the keyboard doesn't leave black bars above the video or cover it. Keep the
  // player viewport >= 200px tall (YouTube minimum).
  const fittedLandscapeHeight = Math.round((stageWidth * 9) / 16);
  const playerWidth =
    isYoutubeLandscape && fittedLandscapeHeight > stageHeight
      ? Math.round((stageHeight * 16) / 9)
      : stageWidth;
  const playerHeight = isYoutubeLandscape
    ? Math.min(stageHeight, Math.max(MIN_YOUTUBE_PLAYER_SIZE, fittedLandscapeHeight))
    : stageHeight;

  // Landscape split view: rail | video | chat panel. Keep the video stage at least
  // MIN_LANDSCAPE_VIDEO_WIDTH wide (YouTube requires a >= 200x200 player viewport).
  const landscapeContentWidth = windowWidth - insets.left - insets.right - LANDSCAPE_RAIL_WIDTH;
  const landscapeChatPanelWidth = Math.max(
    0,
    Math.min(
      Math.round(Math.min(360, Math.max(260, windowWidth * 0.38))),
      landscapeContentWidth - MIN_LANDSCAPE_VIDEO_WIDTH,
    ),
  );
  // In landscape only the chat panel moves above the keyboard; shrinking the whole room would
  // squeeze the video below the minimum player height.
  const landscapeChatKeyboardPadding =
    isYoutubeLandscape && keyboardHeight > 0
      ? (Platform.OS === "ios" ? keyboardHeight : androidKeyboardPadding) + KEYBOARD_GAP
      : 0;

  return (
    <KeyboardAvoidingView
      className={`flex-1 ${isYoutubeLandscape ? "bg-black" : "bg-[#0A0A0A]"}`}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      enabled={!isYoutubeLandscape}
      // The KAV frame already starts below the SafeAreaView's top padding (frame.y = insets.top),
      // so an extra insets.top offset double-counts the notch and leaves a gap above the keyboard.
      keyboardVerticalOffset={0}
      onLayout={handleRootLayout}
      style={
        androidKeyboardPadding > 0 && !isYoutubeLandscape
          ? { paddingBottom: androidKeyboardPadding }
          : undefined
      }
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
        <View className={isYoutubeLandscape ? "flex-1 flex-row bg-black" : undefined}>
          <View
            className={
              isYoutubeLandscape
                ? "flex-1 h-full bg-black overflow-hidden items-center justify-start"
                : "aspect-video w-full bg-black overflow-hidden"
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

          {showLandscapeChatOverlay ? (
            <View
              testID="landscape-youtube-chat-panel"
              className="bg-[#0A0A0A] border-l border-[#1F1F1F] px-3 pt-2"
              style={{
                width: landscapeChatPanelWidth,
                paddingBottom: landscapeChatKeyboardPadding > 0 ? landscapeChatKeyboardPadding : 8,
              }}
            >
              {/* Compact one-line header; the rail's chat button (top-right) closes the panel. */}
              <View className="flex-row items-baseline gap-1.5 pb-1.5 border-b border-[#1F1F1F]">
                <Text className="text-sm font-bold text-white">Chat</Text>
                <Text className="text-[11px] text-[#A3A3A3]" numberOfLines={1}>
                  · {listenerLabel}
                </Text>
              </View>

              <RoomChatList
                messages={messages}
                currentUserId={currentUserId}
                isOffline={viewModel.isConnectionLost}
                compact
                emptySubtitle={`Send a message, or tap ${DEFAULT_REACTION} to react.`}
                onRetryMessage={onRetryMessage}
              />

              <ChatComposer
                inputRef={landscapeChatInputRef}
                testID="landscape-chat-input"
                placeholder="Message..."
                value={draftMessage}
                onChangeText={setDraftMessage}
                onSend={handleSendPress}
                onSendReaction={onSendReaction}
              />
            </View>
          ) : null}

          {/* Landscape controls live in a rail at the right edge, never on top of the video
              (YouTube API policy: no overlays in front of the embedded player). */}
          {isYoutubeLandscape ? (
            <View
              testID="landscape-control-rail"
              className="items-center justify-between py-3 border-l border-[#1F1F1F]"
              style={{ width: LANDSCAPE_RAIL_WIDTH }}
            >
              <Pressable
                testID="landscape-youtube-chat-button"
                accessibilityRole="button"
                accessibilityLabel={
                  showLandscapeChatOverlay ? "Close Watch Party Chat" : "Open Watch Party Chat"
                }
                accessibilityState={{ expanded: showLandscapeChatOverlay }}
                className={`w-11 h-11 rounded-full items-center justify-center ${
                  showLandscapeChatOverlay
                    ? "bg-[#262626] active:bg-[#333333]"
                    : "bg-[#FF6B4A] active:opacity-90"
                }`}
                onPress={() => {
                  void handleLandscapeChatTap();
                }}
              >
                {/* Same spot toggles: chat bubble opens, ✕ closes. */}
                <Ionicons
                  name={showLandscapeChatOverlay ? "close" : "chatbubble-ellipses"}
                  size={showLandscapeChatOverlay ? 22 : 19}
                  color={showLandscapeChatOverlay ? "#FFFFFF" : "#0A0A0A"}
                />
              </Pressable>

              <Pressable
                testID="exit-landscape-button"
                accessibilityRole="button"
                accessibilityLabel="Exit Landscape"
                className="w-11 h-11 rounded-full bg-[#1A1A1A] border border-white/15 items-center justify-center active:bg-[#262626]"
                onPress={() => {
                  void handleExitLandscape();
                }}
              >
                <Ionicons name="contract-outline" size={20} color="#FFFFFF" />
              </Pressable>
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
