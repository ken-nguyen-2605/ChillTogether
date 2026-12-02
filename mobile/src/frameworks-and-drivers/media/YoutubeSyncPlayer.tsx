import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { WebViewProps } from "react-native-webview";
import YoutubeIframe, {
  PLAYER_STATES,
  type InitialPlayerParams,
  type YoutubeIframeRef,
} from "react-native-youtube-iframe";
import { computeExpectedPlaybackPositionMs, shouldCorrectDrift } from "./media-url-utils";

/**
 * Layer 4 (Frameworks & Drivers): Synchronized YouTube Watch Party player using YouTube's
 * native player controls (`controls: true`) with delta-polled scrub/play-state detection,
 * echo suppression, and guarded drift correction (<= 500 ms SLA) without iOS reload loops.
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
  onUserPlayStateChange?: (isPlaying: boolean, positionMs: number) => void;
  onUserSeek?: (targetPositionMs: number) => void;
  onPlayerError?: (error: string) => void;
}

const POLL_INTERVAL_MS = 1000;
const SEEK_COOLDOWN_MS = 3000;
const REMOTE_SUPPRESS_MS = 2200;
const LOCAL_ECHO_WINDOW_MS = 2500;
const LOCAL_ECHO_TOLERANCE_MS = 800;
const LOCAL_SEEK_THRESHOLD_MS = 1200;
const PAUSE_DEBOUNCE_MS = 350;
const STARTUP_SEEK_GRACE_MS = 2500;
const MAX_CONSECUTIVE_DRIFT_SEEKS = 2;
const MAX_SEEK_LEAD_MS = 1500;
const YOUTUBE_CONTENT_SCALE = 0.9;

const YOUTUBE_INITIAL_PLAYER_PARAMS: InitialPlayerParams = {
  controls: true,
  rel: false,
  iv_load_policy: 3,
  preventFullScreen: false,
};

const YOUTUBE_WEBVIEW_PROPS: WebViewProps = {
  allowsInlineMediaPlayback: true,
  mediaPlaybackRequiresUserAction: false,
  scrollEnabled: false,
  bounces: false,
};

interface SampleSnapshot {
  timeMs: number;
  sampledAtMs: number;
  wasPlaying: boolean;
}

interface LocalActionSnapshot {
  isPlaying: boolean;
  positionMs: number;
  atMs: number;
}

function projectSampleTimeMs(
  sample: SampleSnapshot,
  isCurrentlyPlaying: boolean,
  nowMs: number,
): number {
  const elapsedMs =
    sample.wasPlaying && isCurrentlyPlaying ? Math.max(0, nowMs - sample.sampledAtMs) : 0;
  return sample.timeMs + elapsedMs;
}

function YoutubeSyncPlayerComponent({
  videoId,
  isPlaying,
  playbackPositionMs,
  serverTimestampMs,
  durationMs,
  clockOffsetMs,
  width,
  height,
  onUserPlayStateChange,
  onUserSeek,
  onPlayerError,
}: YoutubeSyncPlayerProps): React.JSX.Element {
  const playerRef = useRef<YoutubeIframeRef | null>(null);
  const [readyVideoId, setReadyVideoId] = useState<string | null>(null);
  const isReady = readyVideoId === videoId;

  const playerStateRef = useRef<PLAYER_STATES>(PLAYER_STATES.UNSTARTED);
  const lastSeekAppliedAtRef = useRef(0);
  const remoteSuppressUntilRef = useRef(0);
  const lastLocalActionRef = useRef<LocalActionSnapshot | null>(null);
  const lastSampleRef = useRef<SampleSnapshot | null>(null);
  const pendingPauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consecutiveDriftSeeksRef = useRef(0);
  const measuredSeekLagMsRef = useRef(0);
  const pendingDriftSeekRef = useRef<{ requestedAtMs: number } | null>(null);
  const handledStartupSyncKeyRef = useRef<string | null>(null);

  const syncParamsRef = useRef({
    isPlaying,
    playbackPositionMs,
    serverTimestampMs,
    durationMs,
    clockOffsetMs,
  });

  const callbacksRef = useRef({
    onUserPlayStateChange,
    onUserSeek,
    onPlayerError,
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

  useEffect(() => {
    callbacksRef.current = {
      onUserPlayStateChange,
      onUserSeek,
      onPlayerError,
    };
  }, [onUserPlayStateChange, onUserSeek, onPlayerError]);

  const clearPendingPause = useCallback(() => {
    if (pendingPauseTimerRef.current) {
      clearTimeout(pendingPauseTimerRef.current);
      pendingPauseTimerRef.current = null;
    }
  }, []);

  // Reset per-video tracking whenever the active YouTube video changes or unmounts.
  useEffect(() => {
    playerStateRef.current = PLAYER_STATES.UNSTARTED;
    lastSampleRef.current = null;
    lastLocalActionRef.current = null;
    consecutiveDriftSeeksRef.current = 0;
    pendingDriftSeekRef.current = null;
    handledStartupSyncKeyRef.current = null;
    clearPendingPause();

    return () => {
      clearPendingPause();
    };
  }, [videoId, clearPendingPause]);

  // Apply authoritative remote playback updates with echo suppression so local actions don't loop.
  useEffect(() => {
    if (!isReady) {
      return;
    }
    const player = playerRef.current;
    if (!player) {
      return;
    }

    const syncKey = `${serverTimestampMs}:${playbackPositionMs}:${isPlaying}`;
    if (handledStartupSyncKeyRef.current === syncKey) {
      handledStartupSyncKeyRef.current = null;
      return;
    }
    handledStartupSyncKeyRef.current = null;

    let cancelled = false;
    consecutiveDriftSeeksRef.current = 0;

    const nowMs = Date.now();
    const expectedMs = computeExpectedPlaybackPositionMs({
      isPlaying,
      playbackPositionMs,
      serverTimestampMs,
      durationMs,
      clockOffsetMs,
      nowMs,
    });

    const lastLocal = lastLocalActionRef.current;
    if (lastLocal && nowMs - lastLocal.atMs <= LOCAL_ECHO_WINDOW_MS) {
      const projectedLocalMs =
        lastLocal.positionMs + (lastLocal.isPlaying ? Math.max(0, nowMs - lastLocal.atMs) : 0);
      if (
        lastLocal.isPlaying === isPlaying &&
        Math.abs(expectedMs - projectedLocalMs) <= LOCAL_ECHO_TOLERANCE_MS
      ) {
        return;
      }
    }

    remoteSuppressUntilRef.current = nowMs + REMOTE_SUPPRESS_MS;
    clearPendingPause();

    void (async () => {
      let actualMs: number | null = null;
      try {
        const currentSec = await player.getCurrentTime();
        actualMs = Math.max(0, Math.round(currentSec * 1000));
      } catch {
        actualMs = null;
      }

      if (cancelled) {
        return;
      }

      const appliedAtMs = Date.now();
      if (!isPlaying && actualMs !== null && !shouldCorrectDrift(expectedMs, actualMs)) {
        lastSampleRef.current = {
          timeMs: actualMs,
          sampledAtMs: appliedAtMs,
          wasPlaying: false,
        };
        return;
      }

      if (actualMs === null || shouldCorrectDrift(expectedMs, actualMs)) {
        lastSeekAppliedAtRef.current = appliedAtMs;
        lastSampleRef.current = {
          timeMs: expectedMs,
          sampledAtMs: appliedAtMs,
          wasPlaying: isPlaying,
        };
        player.seekTo(expectedMs / 1000, true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isReady,
    playbackPositionMs,
    serverTimestampMs,
    isPlaying,
    durationMs,
    clockOffsetMs,
    clearPendingPause,
  ]);

  // Delta polling for native scrubber seeks + guarded drift correction while actively PLAYING.
  useEffect(() => {
    if (!isReady) {
      return;
    }

    const interval = setInterval(() => {
      const player = playerRef.current;
      const state = playerStateRef.current;
      if (!player) {
        return;
      }
      if (Date.now() < remoteSuppressUntilRef.current) {
        return;
      }
      if (state !== PLAYER_STATES.PLAYING && state !== PLAYER_STATES.PAUSED) {
        return;
      }

      void (async () => {
        let actualMs: number;
        try {
          const currentSec = await player.getCurrentTime();
          actualMs = Math.max(0, Math.round(currentSec * 1000));
        } catch {
          return;
        }

        const nowMs = Date.now();
        if (nowMs < remoteSuppressUntilRef.current) {
          return;
        }
        const currentState = playerStateRef.current;
        if (currentState !== PLAYER_STATES.PLAYING && currentState !== PLAYER_STATES.PAUSED) {
          return;
        }

        const currentlyPlaying = currentState === PLAYER_STATES.PLAYING;
        const prevSample = lastSampleRef.current;

        // Step 1: Detect native scrubber jumps via time delta outside normal playback progression.
        if (prevSample) {
          const expectedLocalMs = projectSampleTimeMs(prevSample, currentlyPlaying, nowMs);
          const jumpMs = Math.abs(actualMs - expectedLocalMs);
          lastSampleRef.current = {
            timeMs: actualMs,
            sampledAtMs: nowMs,
            wasPlaying: currentlyPlaying,
          };

          if (jumpMs >= LOCAL_SEEK_THRESHOLD_MS) {
            clearPendingPause();
            lastLocalActionRef.current = {
              isPlaying: currentlyPlaying,
              positionMs: actualMs,
              atMs: nowMs,
            };
            lastSeekAppliedAtRef.current = nowMs;
            callbacksRef.current.onUserSeek?.(actualMs);
            return;
          }
        } else {
          lastSampleRef.current = {
            timeMs: actualMs,
            sampledAtMs: nowMs,
            wasPlaying: currentlyPlaying,
          };
        }

        // Step 2: Guarded drift correction — strictly only while actively PLAYING with settle cooldown.
        const params = syncParamsRef.current;
        if (currentState !== PLAYER_STATES.PLAYING || !params.isPlaying) {
          return;
        }
        if (nowMs - lastSeekAppliedAtRef.current < SEEK_COOLDOWN_MS) {
          return;
        }

        const expectedServerMs = computeExpectedPlaybackPositionMs({ ...params, nowMs });
        if (!shouldCorrectDrift(expectedServerMs, actualMs)) {
          consecutiveDriftSeeksRef.current = 0;
          return;
        }

        if (consecutiveDriftSeeksRef.current >= MAX_CONSECUTIVE_DRIFT_SEEKS) {
          return;
        }

        const leadMs = Math.min(MAX_SEEK_LEAD_MS, measuredSeekLagMsRef.current);
        const rawTargetMs = expectedServerMs + leadMs;
        const targetMs =
          params.durationMs > 0 ? Math.min(params.durationMs, rawTargetMs) : rawTargetMs;

        consecutiveDriftSeeksRef.current += 1;
        lastSeekAppliedAtRef.current = nowMs;
        remoteSuppressUntilRef.current = nowMs + REMOTE_SUPPRESS_MS;
        pendingDriftSeekRef.current = { requestedAtMs: nowMs };
        lastSampleRef.current = {
          timeMs: targetMs,
          sampledAtMs: nowMs,
          wasPlaying: true,
        };
        player.seekTo(targetMs / 1000, true);
      })();
    }, POLL_INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [isReady, clearPendingPause]);

  const handleReady = useCallback(() => {
    const nowMs = Date.now();
    const params = syncParamsRef.current;
    const expectedMs = computeExpectedPlaybackPositionMs({ ...params, nowMs });

    remoteSuppressUntilRef.current = nowMs + REMOTE_SUPPRESS_MS;
    lastSeekAppliedAtRef.current = nowMs;
    handledStartupSyncKeyRef.current = `${params.serverTimestampMs}:${params.playbackPositionMs}:${params.isPlaying}`;

    const player = playerRef.current;
    if (player && expectedMs > STARTUP_SEEK_GRACE_MS) {
      lastSampleRef.current = {
        timeMs: expectedMs,
        sampledAtMs: nowMs,
        wasPlaying: params.isPlaying,
      };
      player.seekTo(expectedMs / 1000, true);
    }

    setReadyVideoId(videoId);
  }, [videoId]);

  const handleChangeState = useCallback(
    (state: PLAYER_STATES) => {
      playerStateRef.current = state;

      if (state === PLAYER_STATES.BUFFERING) {
        clearPendingPause();
        return;
      }

      if (state === PLAYER_STATES.PLAYING) {
        clearPendingPause();

        if (pendingDriftSeekRef.current) {
          const lagMs = Math.max(0, Date.now() - pendingDriftSeekRef.current.requestedAtMs);
          measuredSeekLagMsRef.current = Math.min(MAX_SEEK_LEAD_MS, lagMs);
          pendingDriftSeekRef.current = null;
        }

        if (Date.now() < remoteSuppressUntilRef.current) {
          return;
        }

        const player = playerRef.current;
        if (!player) {
          return;
        }

        void (async () => {
          let actualMs: number;
          try {
            const currentSec = await player.getCurrentTime();
            actualMs = Math.max(0, Math.round(currentSec * 1000));
          } catch {
            return;
          }

          const nowMs = Date.now();
          if (
            nowMs < remoteSuppressUntilRef.current ||
            playerStateRef.current !== PLAYER_STATES.PLAYING
          ) {
            return;
          }

          const prevSample = lastSampleRef.current;
          lastSampleRef.current = {
            timeMs: actualMs,
            sampledAtMs: nowMs,
            wasPlaying: true,
          };

          if (!syncParamsRef.current.isPlaying) {
            lastLocalActionRef.current = {
              isPlaying: true,
              positionMs: actualMs,
              atMs: nowMs,
            };
            lastSeekAppliedAtRef.current = nowMs;
            callbacksRef.current.onUserPlayStateChange?.(true, actualMs);
            return;
          }

          if (prevSample) {
            const expectedLocalMs = projectSampleTimeMs(prevSample, true, nowMs);
            if (Math.abs(actualMs - expectedLocalMs) >= LOCAL_SEEK_THRESHOLD_MS) {
              lastLocalActionRef.current = {
                isPlaying: true,
                positionMs: actualMs,
                atMs: nowMs,
              };
              lastSeekAppliedAtRef.current = nowMs;
              callbacksRef.current.onUserSeek?.(actualMs);
            }
          }
        })();
        return;
      }

      if (state === PLAYER_STATES.PAUSED) {
        if (Date.now() < remoteSuppressUntilRef.current || !syncParamsRef.current.isPlaying) {
          return;
        }

        clearPendingPause();
        pendingPauseTimerRef.current = setTimeout(() => {
          pendingPauseTimerRef.current = null;
          if (
            playerStateRef.current !== PLAYER_STATES.PAUSED ||
            !syncParamsRef.current.isPlaying ||
            Date.now() < remoteSuppressUntilRef.current
          ) {
            return;
          }

          const player = playerRef.current;
          if (!player) {
            return;
          }

          void (async () => {
            let actualMs: number;
            try {
              const currentSec = await player.getCurrentTime();
              actualMs = Math.max(0, Math.round(currentSec * 1000));
            } catch {
              return;
            }

            const nowMs = Date.now();
            if (
              playerStateRef.current !== PLAYER_STATES.PAUSED ||
              !syncParamsRef.current.isPlaying ||
              nowMs < remoteSuppressUntilRef.current
            ) {
              return;
            }

            lastSampleRef.current = {
              timeMs: actualMs,
              sampledAtMs: nowMs,
              wasPlaying: false,
            };
            lastLocalActionRef.current = {
              isPlaying: false,
              positionMs: actualMs,
              atMs: nowMs,
            };
            callbacksRef.current.onUserPlayStateChange?.(false, actualMs);
          })();
        }, PAUSE_DEBOUNCE_MS);
      }
    },
    [clearPendingPause],
  );

  const handleError = useCallback((err: string) => {
    callbacksRef.current.onPlayerError?.(err);
  }, []);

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
        onError={handleError}
        contentScale={YOUTUBE_CONTENT_SCALE}
        initialPlayerParams={YOUTUBE_INITIAL_PLAYER_PARAMS}
        webViewProps={YOUTUBE_WEBVIEW_PROPS}
      />
    </View>
  );
}

export const YoutubeSyncPlayer = React.memo(YoutubeSyncPlayerComponent);
