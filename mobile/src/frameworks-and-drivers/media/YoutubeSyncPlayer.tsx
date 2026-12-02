import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import YoutubeIframe, { PLAYER_STATES, type YoutubeIframeRef } from "react-native-youtube-iframe";
import { computeExpectedPlaybackPositionMs, shouldCorrectDrift } from "./media-url-utils";

/**
 * Layer 4 (Frameworks & Drivers): Synchronized YouTube Watch Party player built on
 * `react-native-youtube-iframe` with automatic drift correction (<= 500 ms SLA).
 */

export interface YoutubeSyncPlayerProps {
  videoId: string;
  isPlaying: boolean;
  playbackPositionMs: number;
  serverTimestampMs: number;
  durationMs: number;
  clockOffsetMs: number;
  width: number;
  height: number;
  onPositionChange?: (positionMs: number) => void;
  onDurationDetected?: (durationMs: number) => void;
  onPlayerError?: (error: string) => void;
}

const DRIFT_POLL_INTERVAL_MS = 1000;
const SEEK_COOLDOWN_MS = 1400;

export function YoutubeSyncPlayer({
  videoId,
  isPlaying,
  playbackPositionMs,
  serverTimestampMs,
  durationMs,
  clockOffsetMs,
  width,
  height,
  onPositionChange,
  onDurationDetected,
  onPlayerError,
}: YoutubeSyncPlayerProps): React.JSX.Element {
  const playerRef = useRef<YoutubeIframeRef | null>(null);
  const [readyVideoId, setReadyVideoId] = useState<string | null>(null);
  const isReady = readyVideoId === videoId;
  const lastSeekAppliedAtRef = useRef(0);
  const syncParamsRef = useRef({
    isPlaying,
    playbackPositionMs,
    serverTimestampMs,
    durationMs,
    clockOffsetMs,
  });

  useEffect(() => {
    syncParamsRef.current = {
      isPlaying,
      playbackPositionMs,
      serverTimestampMs,
      durationMs,
      clockOffsetMs,
    };
  }, [isPlaying, playbackPositionMs, serverTimestampMs, durationMs, clockOffsetMs]);

  const applyDriftCheck = useCallback(
    async (force = false) => {
      const player = playerRef.current;
      if (!player || !isReady) {
        return;
      }

      const nowMs = Date.now();
      const params = syncParamsRef.current;
      const expectedMs = computeExpectedPlaybackPositionMs({ ...params, nowMs });

      try {
        const currentSec = await player.getCurrentTime();
        const actualMs = Math.max(0, Math.round(currentSec * 1000));
        onPositionChange?.(actualMs);

        const withinCooldown = nowMs - lastSeekAppliedAtRef.current < SEEK_COOLDOWN_MS;
        if (force || (!withinCooldown && shouldCorrectDrift(expectedMs, actualMs))) {
          if (shouldCorrectDrift(expectedMs, actualMs)) {
            lastSeekAppliedAtRef.current = nowMs;
            player.seekTo(expectedMs / 1000, true);
            onPositionChange?.(expectedMs);
          }
        }
      } catch {
        // Ignore transient WebView bridge errors while iframe is loading or unmounting.
      }
    },
    [isReady, onPositionChange],
  );

  // Immediately align position when authoritative server sync state changes.
  useEffect(() => {
    if (!isReady) {
      return;
    }
    void applyDriftCheck(true);
  }, [isReady, playbackPositionMs, serverTimestampMs, isPlaying, applyDriftCheck]);

  // Continuously monitor and correct playback drift within <= 500 ms.
  useEffect(() => {
    if (!isReady) {
      return;
    }
    const interval = setInterval(() => {
      void applyDriftCheck(false);
    }, DRIFT_POLL_INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [isReady, applyDriftCheck]);

  const handleReady = useCallback(() => {
    setReadyVideoId(videoId);
    const player = playerRef.current;
    if (!player) {
      return;
    }

    const params = syncParamsRef.current;
    const expectedMs = computeExpectedPlaybackPositionMs(params);
    if (expectedMs > 300) {
      lastSeekAppliedAtRef.current = Date.now();
      player.seekTo(expectedMs / 1000, true);
      onPositionChange?.(expectedMs);
    }

    void player
      .getDuration()
      .then((sec) => {
        if (Number.isFinite(sec) && sec > 0) {
          onDurationDetected?.(Math.round(sec * 1000));
        }
      })
      .catch(() => {
        // Fallback to metadata durationMs when iframe duration is unavailable.
      });
  }, [videoId, onDurationDetected, onPositionChange]);

  const handleChangeState = useCallback(
    (state: PLAYER_STATES) => {
      if (state === PLAYER_STATES.PLAYING) {
        void applyDriftCheck(false);
      }
    },
    [applyDriftCheck],
  );

  return (
    <View className="bg-black overflow-hidden" style={{ width, height }}>
      <YoutubeIframe
        ref={playerRef}
        width={width}
        height={height}
        videoId={videoId}
        play={isPlaying}
        onReady={handleReady}
        onChangeState={handleChangeState}
        onError={(err: string) => onPlayerError?.(err)}
        initialPlayerParams={{
          controls: false,
          rel: false,
          preventFullScreen: true,
        }}
        webViewProps={{
          allowsInlineMediaPlayback: true,
          mediaPlaybackRequiresUserAction: false,
          scrollEnabled: false,
        }}
      />
    </View>
  );
}
