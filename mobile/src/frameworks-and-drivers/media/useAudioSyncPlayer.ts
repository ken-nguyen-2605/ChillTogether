import { useEffect, useMemo, useRef, useState } from "react";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import {
  computeExpectedPlaybackPositionMs,
  isPlayableAudioUrl,
  shouldCorrectDrift,
} from "./media-url-utils";

/**
 * Layer 4 (Frameworks & Drivers): Synchronized Music audio player hook backed by `expo-audio`
 * (Expo Go compatible) with initial-join seek sync, automatic drift correction (<= 500 ms SLA),
 * track-end detection, and clock fallback when offline or playing mock catalog URLs.
 */

export interface UseAudioSyncPlayerParams {
  enabled: boolean;
  streamUrl: string | null;
  isPlaying: boolean;
  playbackPositionMs: number;
  serverTimestampMs: number;
  durationMs: number;
  clockOffsetMs: number;
  participantCount?: number;
  /** Shown in the Android media notification and on the iOS/Android lock screen. */
  lockScreenTitle?: string;
  lockScreenArtworkUrl?: string | null;
  onStartFromBeginning?: () => void;
  onTrackEnded?: () => void;
}

const LOCK_SCREEN_ARTIST = "ChillTogether";

export interface AudioSyncPlayerState {
  positionMs: number;
  durationMs: number;
  isLoaded: boolean;
  isLoading: boolean;
  isBuffering: boolean;
}

const SEEK_COOLDOWN_MS = 1200;

export function useAudioSyncPlayer({
  enabled,
  streamUrl,
  isPlaying,
  playbackPositionMs,
  serverTimestampMs,
  durationMs,
  clockOffsetMs,
  participantCount = 1,
  lockScreenTitle,
  lockScreenArtworkUrl,
  onStartFromBeginning,
  onTrackEnded,
}: UseAudioSyncPlayerParams): AudioSyncPlayerState {
  const audioSource = useMemo(() => {
    if (!enabled || !isPlayableAudioUrl(streamUrl)) {
      return null;
    }
    return { uri: streamUrl as string };
  }, [enabled, streamUrl]);

  const player = useAudioPlayer(audioSource, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [syncedUrl, setSyncedUrl] = useState<string | null>(null);
  const lastSeekAppliedAtRef = useRef(0);
  const audioModeConfiguredRef = useRef(false);
  const initialSyncedUrlRef = useRef<string | null>(null);
  const endedFiredUrlRef = useRef<string | null>(null);
  const onStartFromBeginningRef = useRef(onStartFromBeginning);
  const onTrackEndedRef = useRef(onTrackEnded);
  const latestSyncRef = useRef({
    isPlaying,
    playbackPositionMs,
    serverTimestampMs,
    durationMs,
    clockOffsetMs,
    participantCount,
  });

  useEffect(() => {
    onStartFromBeginningRef.current = onStartFromBeginning;
  }, [onStartFromBeginning]);

  useEffect(() => {
    onTrackEndedRef.current = onTrackEnded;
  }, [onTrackEnded]);

  useEffect(() => {
    latestSyncRef.current = {
      isPlaying,
      playbackPositionMs,
      serverTimestampMs,
      durationMs,
      clockOffsetMs,
      participantCount,
    };
  }, [
    isPlaying,
    playbackPositionMs,
    serverTimestampMs,
    durationMs,
    clockOffsetMs,
    participantCount,
  ]);

  const [clockNowMs, setClockNowMs] = useState(() => Date.now());

  // Reset per-track flags whenever the active audio URL changes.
  useEffect(() => {
    initialSyncedUrlRef.current = null;
    endedFiredUrlRef.current = null;
    lastSeekAppliedAtRef.current = 0;
  }, [streamUrl]);

  // Configure Expo Audio session for background/silent-mode playback once when Music mode starts.
  useEffect(() => {
    if (!enabled || audioModeConfiguredRef.current) {
      return;
    }
    audioModeConfiguredRef.current = true;
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      // Lock screen controls (below) require exclusive audio focus.
      interruptionMode: "doNotMix",
    }).catch(() => {
      // Ignore simulator/platform audio session configuration warnings.
    });
  }, [enabled]);

  // Android stops background audio after ~3 minutes unless the player owns the lock screen
  // controls, which runs it in a media-playback foreground service with a notification.
  // Seek and track buttons are hidden: the room state is authoritative, so playback is
  // controlled from the Room screen.
  const audioUri = audioSource?.uri ?? null;
  useEffect(() => {
    if (!audioUri) {
      return;
    }
    try {
      player.setActiveForLockScreen(
        true,
        {
          title: lockScreenTitle || "Music Room",
          artist: LOCK_SCREEN_ARTIST,
          ...(lockScreenArtworkUrl ? { artworkUrl: lockScreenArtworkUrl } : {}),
        },
        {
          showSeekForward: false,
          showSeekBackward: false,
          showNextTrack: false,
          showPreviousTrack: false,
        },
      );
    } catch {
      // Lock screen controls are unavailable on some platforms (e.g. web); playback still works.
    }
    return () => {
      try {
        player.setActiveForLockScreen(false);
      } catch {
        // The player may already be released when the room screen unmounts.
      }
    };
  }, [audioUri, lockScreenTitle, lockScreenArtworkUrl, player]);

  // Initial-join seek-before-play + play/pause synchronization.
  useEffect(() => {
    if (!enabled || !audioSource) {
      if (status.playing) {
        player.pause();
      }
      return;
    }
    if (!status.isLoaded) {
      return;
    }

    const activeUrl = audioSource.uri;
    if (initialSyncedUrlRef.current !== activeUrl) {
      initialSyncedUrlRef.current = activeUrl;
      const sync = latestSyncRef.current;
      const isSoloFreshStart = sync.participantCount <= 1 && sync.playbackPositionMs === 0;
      const effectiveDuration =
        status.duration > 0 ? Math.round(status.duration * 1000) : sync.durationMs;
      const expectedMs = isSoloFreshStart
        ? 0
        : computeExpectedPlaybackPositionMs({
            isPlaying: sync.isPlaying,
            playbackPositionMs: sync.playbackPositionMs,
            serverTimestampMs: sync.serverTimestampMs,
            durationMs: effectiveDuration,
            clockOffsetMs: sync.clockOffsetMs,
          });

      let cancelled = false;
      let verifyTimer: ReturnType<typeof setTimeout> | null = null;

      const startSynced = async (): Promise<void> => {
        if (isSoloFreshStart) {
          lastSeekAppliedAtRef.current = Date.now();
          await player.seekTo(0).catch(() => {});
          if (cancelled) {
            return;
          }
          onStartFromBeginningRef.current?.();
        } else if (expectedMs > 500) {
          lastSeekAppliedAtRef.current = Date.now();
          await player.seekTo(expectedMs / 1000).catch(() => {});
        }
        if (cancelled) {
          return;
        }
        if (latestSyncRef.current.isPlaying) {
          player.play();
        } else {
          player.pause();
        }
        setSyncedUrl(activeUrl);

        // For joiners syncing into an active room, iOS AVPlayer can drop an early seek
        // on remote MP3 streams before first frames decode; verify once and re-seek if needed.
        if (!isSoloFreshStart) {
          verifyTimer = setTimeout(() => {
            if (cancelled) {
              return;
            }
            const latest = latestSyncRef.current;
            const dur =
              status.duration > 0 ? Math.round(status.duration * 1000) : latest.durationMs;
            const targetMs = computeExpectedPlaybackPositionMs({
              isPlaying: latest.isPlaying,
              playbackPositionMs: latest.playbackPositionMs,
              serverTimestampMs: latest.serverTimestampMs,
              durationMs: dur,
              clockOffsetMs: latest.clockOffsetMs,
            });
            const actualMs = Math.max(0, Math.round((player.currentTime ?? 0) * 1000));
            if (shouldCorrectDrift(targetMs, actualMs)) {
              lastSeekAppliedAtRef.current = Date.now();
              void player.seekTo(targetMs / 1000).catch(() => {});
            }
          }, 650);
        }
      };

      void startSynced();
      return () => {
        cancelled = true;
        if (verifyTimer) {
          clearTimeout(verifyTimer);
        }
      };
    }

    if (syncedUrl !== activeUrl) {
      return;
    }

    if (isPlaying && !status.playing) {
      player.play();
    } else if (!isPlaying && status.playing) {
      player.pause();
    }
  }, [
    enabled,
    audioSource,
    isPlaying,
    status.isLoaded,
    status.playing,
    status.duration,
    syncedUrl,
    player,
  ]);

  // Synchronize native audio seek position whenever authoritative room state or clock offset updates.
  useEffect(() => {
    if (!enabled || !audioSource || !status.isLoaded || syncedUrl !== audioSource.uri) {
      return;
    }
    const expectedMs = computeExpectedPlaybackPositionMs({
      isPlaying,
      playbackPositionMs,
      serverTimestampMs,
      durationMs: status.duration > 0 ? Math.round(status.duration * 1000) : durationMs,
      clockOffsetMs,
    });
    const actualMs = Math.max(0, Math.round(status.currentTime * 1000));
    if (shouldCorrectDrift(expectedMs, actualMs)) {
      lastSeekAppliedAtRef.current = Date.now();
      void player.seekTo(expectedMs / 1000).catch(() => {
        // Ignore transient seek rejections during loading.
      });
    }
    // Intentionally triggered on authoritative sync state changes or clock offset updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    enabled,
    audioSource,
    status.isLoaded,
    syncedUrl,
    playbackPositionMs,
    serverTimestampMs,
    isPlaying,
    clockOffsetMs,
  ]);

  // Continuous drift correction during playback (<= 500 ms SLA).
  useEffect(() => {
    if (
      !enabled ||
      !audioSource ||
      !status.isLoaded ||
      syncedUrl !== audioSource.uri ||
      !isPlaying
    ) {
      return;
    }
    const nowMs = Date.now();
    if (nowMs - lastSeekAppliedAtRef.current < SEEK_COOLDOWN_MS) {
      return;
    }
    const effectiveDurationMs =
      status.duration > 0 ? Math.round(status.duration * 1000) : durationMs;
    const expectedMs = computeExpectedPlaybackPositionMs({
      isPlaying,
      playbackPositionMs,
      serverTimestampMs,
      durationMs: effectiveDurationMs,
      clockOffsetMs,
      nowMs,
    });
    const actualMs = Math.max(0, Math.round(status.currentTime * 1000));
    if (shouldCorrectDrift(expectedMs, actualMs)) {
      lastSeekAppliedAtRef.current = nowMs;
      void player.seekTo(expectedMs / 1000).catch(() => {
        // Ignore transient seek rejections.
      });
    }
  }, [
    enabled,
    audioSource,
    status.isLoaded,
    status.isBuffering,
    status.currentTime,
    status.duration,
    syncedUrl,
    isPlaying,
    playbackPositionMs,
    serverTimestampMs,
    durationMs,
    clockOffsetMs,
    player,
  ]);

  // Notify room when the current track finishes playing so the queue or radio autoplay advances.
  useEffect(() => {
    if (!enabled || !audioSource || !status.isLoaded || !isPlaying) {
      return;
    }
    if (status.didJustFinish && endedFiredUrlRef.current !== audioSource.uri) {
      endedFiredUrlRef.current = audioSource.uri;
      onTrackEndedRef.current?.();
    }
  }, [enabled, audioSource, status.isLoaded, status.didJustFinish, isPlaying]);

  // Synchronized fallback clock ONLY for mock/unplayable streams (when there is no real audioSource).
  // Real audio streams stay frozen while loading so the seek bar doesn't run ahead and jump back.
  useEffect(() => {
    if (!enabled || !isPlaying || audioSource) {
      return;
    }

    const timer = setInterval(() => {
      setClockNowMs(Date.now());
    }, 250);
    return () => {
      clearInterval(timer);
    };
  }, [enabled, audioSource, isPlaying]);

  const fallbackPositionMs = computeExpectedPlaybackPositionMs({
    isPlaying,
    playbackPositionMs,
    serverTimestampMs,
    durationMs,
    clockOffsetMs,
    nowMs: clockNowMs,
  });

  const isAudioReady = Boolean(audioSource && status.isLoaded && syncedUrl === audioSource.uri);

  const effectiveDurationMs =
    audioSource && status.isLoaded && status.duration > 0
      ? Math.round(status.duration * 1000)
      : durationMs;
  const effectivePositionMs = audioSource
    ? isAudioReady
      ? Math.max(0, Math.round(status.currentTime * 1000))
      : Math.max(0, playbackPositionMs)
    : fallbackPositionMs;

  return {
    positionMs: effectivePositionMs,
    durationMs: effectiveDurationMs,
    isLoaded: isAudioReady,
    isLoading: Boolean(audioSource && (!isAudioReady || (status.isBuffering && !status.playing))),
    isBuffering: Boolean(audioSource && status.isBuffering),
  };
}
