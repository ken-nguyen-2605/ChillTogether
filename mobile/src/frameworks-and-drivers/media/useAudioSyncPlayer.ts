import { useEffect, useMemo, useRef, useState } from "react";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import {
  computeExpectedPlaybackPositionMs,
  isPlayableAudioUrl,
  shouldCorrectDrift,
} from "./media-url-utils";

/**
 * Layer 4 (Frameworks & Drivers): Synchronized Music audio player hook backed by `expo-audio`
 * (Expo Go compatible) with automatic drift correction (<= 500 ms SLA) and clock fallback
 * when offline or playing mock catalog URLs.
 */

export interface UseAudioSyncPlayerParams {
  enabled: boolean;
  streamUrl: string | null;
  isPlaying: boolean;
  playbackPositionMs: number;
  serverTimestampMs: number;
  durationMs: number;
  clockOffsetMs: number;
}

export interface AudioSyncPlayerState {
  positionMs: number;
  durationMs: number;
  isLoaded: boolean;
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
}: UseAudioSyncPlayerParams): AudioSyncPlayerState {
  const audioSource = useMemo(() => {
    if (!enabled || !isPlayableAudioUrl(streamUrl)) {
      return null;
    }
    return { uri: streamUrl as string };
  }, [enabled, streamUrl]);

  const player = useAudioPlayer(audioSource, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const lastSeekAppliedAtRef = useRef(0);
  const audioModeConfiguredRef = useRef(false);

  const [clockNowMs, setClockNowMs] = useState(() => Date.now());

  // Configure Expo Audio session for background/silent-mode playback once when Music mode starts.
  useEffect(() => {
    if (!enabled || audioModeConfiguredRef.current) {
      return;
    }
    audioModeConfiguredRef.current = true;
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
    }).catch(() => {
      // Ignore simulator/platform audio session configuration warnings.
    });
  }, [enabled]);

  // Synchronize native audio play/pause state.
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
    if (isPlaying && !status.playing) {
      player.play();
    } else if (!isPlaying && status.playing) {
      player.pause();
    }
  }, [enabled, audioSource, isPlaying, status.isLoaded, status.playing, player]);

  // Synchronize native audio seek position whenever authoritative room state updates.
  useEffect(() => {
    if (!enabled || !audioSource || !status.isLoaded) {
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
        // Ignore transient seek rejections during buffering.
      });
    }
    // Intentionally triggered on authoritative sync state changes or initial load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, audioSource, status.isLoaded, playbackPositionMs, serverTimestampMs, isPlaying]);

  // Continuous drift correction during playback (<= 500 ms SLA).
  useEffect(() => {
    if (!enabled || !audioSource || !status.isLoaded || !isPlaying) {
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
    status.currentTime,
    status.duration,
    isPlaying,
    playbackPositionMs,
    serverTimestampMs,
    durationMs,
    clockOffsetMs,
    player,
  ]);

  // Synchronized fallback clock for offline cache / mock catalog streams.
  useEffect(() => {
    if (!enabled || !isPlaying || (audioSource && status.isLoaded)) {
      return;
    }

    const timer = setInterval(() => {
      setClockNowMs(Date.now());
    }, 250);
    return () => {
      clearInterval(timer);
    };
  }, [enabled, audioSource, status.isLoaded, isPlaying]);

  const fallbackPositionMs = computeExpectedPlaybackPositionMs({
    isPlaying,
    playbackPositionMs,
    serverTimestampMs,
    durationMs,
    clockOffsetMs,
    nowMs: clockNowMs,
  });

  const effectiveDurationMs =
    audioSource && status.isLoaded && status.duration > 0
      ? Math.round(status.duration * 1000)
      : durationMs;
  const effectivePositionMs =
    audioSource && status.isLoaded
      ? Math.max(0, Math.round(status.currentTime * 1000))
      : fallbackPositionMs;

  return {
    positionMs: effectivePositionMs,
    durationMs: effectiveDurationMs,
    isLoaded: Boolean(audioSource && status.isLoaded),
    isBuffering: Boolean(audioSource && status.isBuffering),
  };
}
