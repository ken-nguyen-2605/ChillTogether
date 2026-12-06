import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import YoutubeIframe, {
  PLAYER_STATES,
  type InitialPlayerParams,
  type PlayerDimension,
  type YoutubeIframeRef,
} from "./YoutubeIframe";
import { computeExpectedPlaybackPositionMs } from "./media-url-utils";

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
  /** Pixels, or a percentage of the parent (lets layout animations resize the player natively). */
  width: PlayerDimension;
  height: PlayerDimension;
  onUserPlayStateChange?: (isPlaying: boolean, positionMs: number) => void;
  onUserSeek?: (targetPositionMs: number) => void;
  onPlayerError?: (error: string) => void;
  /** Fired once per video when playback reaches the end (drives queue auto-advance). */
  onEnded?: () => void;
}

const POLL_INTERVAL_MS = 1000;
const SEEK_COOLDOWN_MS = 4000;
const REMOTE_SUPPRESS_MS = 2500;
const LOCAL_ECHO_WINDOW_MS = 2500;
const LOCAL_ECHO_TOLERANCE_MS = 800;
const LOCAL_SEEK_THRESHOLD_MS = 1200;
const PAUSE_DEBOUNCE_MS = 600;
const STARTUP_SEEK_GRACE_MS = 2500;
const FOREGROUND_RESUME_SUPPRESS_MS = 6000;
const YOUTUBE_DRIFT_THRESHOLD_MS = 600;
const DEFAULT_SEEK_LEAD_MS = 450;
const MAX_CONSECUTIVE_DRIFT_SEEKS = 1;
const MAX_SEEK_LEAD_MS = 1200;

const YOUTUBE_INITIAL_PLAYER_PARAMS: InitialPlayerParams = {
  controls: true,
  rel: false,
  iv_load_policy: 3,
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

function exceedsYoutubeDrift(expectedMs: number, actualMs: number): boolean {
  return Math.abs(expectedMs - actualMs) > YOUTUBE_DRIFT_THRESHOLD_MS;
}

function computeSeekLeadMs(measuredLagMs: number, isCurrentlyPlaying: boolean): number {
  if (!isCurrentlyPlaying) {
    return 0;
  }
  const rawLead = measuredLagMs > 0 ? measuredLagMs : DEFAULT_SEEK_LEAD_MS;
  return Math.min(MAX_SEEK_LEAD_MS, rawLead);
}

function logSync(event: string, data: Record<string, unknown>): void {
  if (__DEV__) {
    console.info(`[YT-SYNC] ${event} ${JSON.stringify(data)}`);
  }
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
  onEnded,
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
    onEnded,
  });
  const endedVideoIdRef = useRef<string | null>(null);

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
      onEnded,
    };
  }, [onUserPlayStateChange, onUserSeek, onPlayerError, onEnded]);

  const clearPendingPause = useCallback(() => {
    if (pendingPauseTimerRef.current) {
      clearTimeout(pendingPauseTimerRef.current);
      pendingPauseTimerRef.current = null;
    }
  }, []);

  // While the app is backgrounded the OS freezes the WebView player; when it wakes it reports its
  // stale position/state. That must never be mistaken for a user scrub/pause (it would drag the
  // whole room back), so suppress local-action detection until the server resync lands.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      const nowMs = Date.now();
      if (next !== "active") {
        remoteSuppressUntilRef.current = Number.MAX_SAFE_INTEGER;
      } else {
        remoteSuppressUntilRef.current = nowMs + FOREGROUND_RESUME_SUPPRESS_MS;
        if (
          playerStateRef.current === PLAYER_STATES.PLAYING ||
          playerStateRef.current === PLAYER_STATES.BUFFERING
        ) {
          playerStateRef.current = PLAYER_STATES.PAUSED;
        }
        lastSampleRef.current = null;
        lastLocalActionRef.current = null;
        pendingDriftSeekRef.current = null;
        if (pendingPauseTimerRef.current) {
          clearTimeout(pendingPauseTimerRef.current);
          pendingPauseTimerRef.current = null;
        }
      }
    });
    return () => sub.remove();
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

    const nowMs = Date.now();
    const expectedMs = computeExpectedPlaybackPositionMs({
      isPlaying,
      playbackPositionMs,
      serverTimestampMs,
      durationMs,
      clockOffsetMs,
      nowMs,
    });

    const syncKey = `${serverTimestampMs}:${playbackPositionMs}:${isPlaying}`;
    if (handledStartupSyncKeyRef.current === syncKey) {
      handledStartupSyncKeyRef.current = null;
      logSync("remote_sync", {
        serverTimestampMs,
        playbackPositionMs,
        expectedMs,
        actualMs: null,
        driftMs: null,
        isPlaying,
        decision: "startup_skip",
      });
      return;
    }
    handledStartupSyncKeyRef.current = null;

    let cancelled = false;
    consecutiveDriftSeeksRef.current = 0;

    const lastLocal = lastLocalActionRef.current;
    if (lastLocal && nowMs - lastLocal.atMs <= LOCAL_ECHO_WINDOW_MS) {
      const projectedLocalMs =
        lastLocal.positionMs + (lastLocal.isPlaying ? Math.max(0, nowMs - lastLocal.atMs) : 0);
      if (
        lastLocal.isPlaying === isPlaying &&
        Math.abs(expectedMs - projectedLocalMs) <= LOCAL_ECHO_TOLERANCE_MS
      ) {
        lastSeekAppliedAtRef.current = nowMs;
        logSync("remote_sync", {
          serverTimestampMs,
          playbackPositionMs,
          expectedMs,
          actualMs: null,
          driftMs: null,
          isPlaying,
          decision: "echo_suppressed",
        });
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
      const driftMs = actualMs === null ? null : expectedMs - actualMs;

      if (!isPlaying && actualMs !== null && !exceedsYoutubeDrift(expectedMs, actualMs)) {
        if (playerStateRef.current === PLAYER_STATES.PLAYING) {
          player.pause();
        }
        lastSampleRef.current = {
          timeMs: actualMs,
          sampledAtMs: appliedAtMs,
          wasPlaying: false,
        };
        logSync("remote_sync", {
          serverTimestampMs,
          playbackPositionMs,
          expectedMs,
          actualMs,
          driftMs,
          isPlaying,
          decision: "pause_skip_seek",
        });
        return;
      }

      if (actualMs === null || exceedsYoutubeDrift(expectedMs, actualMs)) {
        const leadMs = computeSeekLeadMs(measuredSeekLagMsRef.current, isPlaying);
        const rawTargetMs = expectedMs + leadMs;
        const targetMs = durationMs > 0 ? Math.min(durationMs, rawTargetMs) : rawTargetMs;

        lastSeekAppliedAtRef.current = appliedAtMs;
        pendingDriftSeekRef.current = isPlaying ? { requestedAtMs: appliedAtMs } : null;
        lastSampleRef.current = {
          timeMs: targetMs,
          sampledAtMs: appliedAtMs,
          wasPlaying: isPlaying,
        };
        logSync("remote_sync", {
          serverTimestampMs,
          playbackPositionMs,
          expectedMs,
          actualMs,
          driftMs,
          leadMs,
          targetMs,
          isPlaying,
          decision: "seek_applied",
        });
        player.seekTo(targetMs / 1000, true);
        if (isPlaying) {
          player.play();
        } else {
          player.pause();
        }
        return;
      }

      if (isPlaying) {
        player.play();
      } else if (playerStateRef.current === PLAYER_STATES.PLAYING) {
        player.pause();
      }

      logSync("remote_sync", {
        serverTimestampMs,
        playbackPositionMs,
        expectedMs,
        actualMs,
        driftMs,
        isPlaying,
        decision: "within_threshold",
      });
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
            logSync("local_scrub", {
              actualMs,
              expectedLocalMs,
              jumpMs,
              isPlaying: currentlyPlaying,
            });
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

        const expectedServerMs = computeExpectedPlaybackPositionMs({ ...params, nowMs });
        const driftMs = expectedServerMs - actualMs;
        const absDriftMs = Math.abs(driftMs);
        const cooldownRemainingMs = Math.max(
          0,
          SEEK_COOLDOWN_MS - (nowMs - lastSeekAppliedAtRef.current),
        );

        if (cooldownRemainingMs > 0) {
          if (absDriftMs > 300) {
            logSync("drift_check", {
              actualMs,
              expectedServerMs,
              driftMs,
              cooldownRemainingMs,
              consecutiveSeeks: consecutiveDriftSeeksRef.current,
              measuredLagMs: measuredSeekLagMsRef.current,
              decision: "in_cooldown",
            });
          }
          return;
        }

        if (!exceedsYoutubeDrift(expectedServerMs, actualMs)) {
          if (absDriftMs > 300) {
            logSync("drift_check", {
              actualMs,
              expectedServerMs,
              driftMs,
              cooldownRemainingMs: 0,
              consecutiveSeeks: consecutiveDriftSeeksRef.current,
              measuredLagMs: measuredSeekLagMsRef.current,
              decision: "within_threshold",
            });
          }
          consecutiveDriftSeeksRef.current = 0;
          return;
        }

        if (consecutiveDriftSeeksRef.current >= MAX_CONSECUTIVE_DRIFT_SEEKS) {
          logSync("drift_check", {
            actualMs,
            expectedServerMs,
            driftMs,
            cooldownRemainingMs: 0,
            consecutiveSeeks: consecutiveDriftSeeksRef.current,
            measuredLagMs: measuredSeekLagMsRef.current,
            decision: "circuit_breaker",
          });
          return;
        }

        const leadMs = computeSeekLeadMs(measuredSeekLagMsRef.current, true);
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
        logSync("drift_check", {
          actualMs,
          expectedServerMs,
          driftMs,
          cooldownRemainingMs: 0,
          consecutiveSeeks: consecutiveDriftSeeksRef.current,
          measuredLagMs: measuredSeekLagMsRef.current,
          targetMs,
          decision: "drift_seek_applied",
        });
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
    const didStartupSeek = Boolean(player && expectedMs > STARTUP_SEEK_GRACE_MS);
    if (player && didStartupSeek) {
      lastSampleRef.current = {
        timeMs: expectedMs,
        sampledAtMs: nowMs,
        wasPlaying: params.isPlaying,
      };
      player.seekTo(expectedMs / 1000, true);
    }

    logSync("ready", {
      videoId,
      expectedMs,
      didStartupSeek,
      isPlaying: params.isPlaying,
    });
    setReadyVideoId(videoId);
  }, [videoId]);

  const handleChangeState = useCallback(
    (state: PLAYER_STATES) => {
      const prevState = playerStateRef.current;
      playerStateRef.current = state;
      const suppressRemainingMs = Math.max(0, remoteSuppressUntilRef.current - Date.now());
      logSync("state_change", {
        from: prevState,
        to: state,
        isPlayingProp: syncParamsRef.current.isPlaying,
        suppressRemainingMs,
      });

      if (state === PLAYER_STATES.ENDED) {
        clearPendingPause();
        if (endedVideoIdRef.current !== videoId) {
          endedVideoIdRef.current = videoId;
          callbacksRef.current.onEnded?.();
        }
        return;
      }

      if (state === PLAYER_STATES.BUFFERING) {
        clearPendingPause();
        return;
      }

      if (state === PLAYER_STATES.PLAYING) {
        clearPendingPause();
        endedVideoIdRef.current = null;

        if (pendingDriftSeekRef.current) {
          const clampedLag = Math.min(
            MAX_SEEK_LEAD_MS,
            Math.max(0, Date.now() - pendingDriftSeekRef.current.requestedAtMs),
          );
          measuredSeekLagMsRef.current =
            measuredSeekLagMsRef.current > 0
              ? Math.round(measuredSeekLagMsRef.current * 0.4 + clampedLag * 0.6)
              : clampedLag;
          pendingDriftSeekRef.current = null;
          logSync("drift_seek_settled", {
            measuredLagMs: measuredSeekLagMsRef.current,
            sampleLagMs: clampedLag,
          });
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
            logSync("local_play_state", { nextPlaying: true, actualMs });
            callbacksRef.current.onUserPlayStateChange?.(true, actualMs);
            return;
          }

          if (prevSample) {
            const expectedLocalMs = projectSampleTimeMs(prevSample, true, nowMs);
            const jumpMs = Math.abs(actualMs - expectedLocalMs);
            if (jumpMs >= LOCAL_SEEK_THRESHOLD_MS) {
              lastLocalActionRef.current = {
                isPlaying: true,
                positionMs: actualMs,
                atMs: nowMs,
              };
              lastSeekAppliedAtRef.current = nowMs;
              logSync("local_scrub_on_play", { actualMs, expectedLocalMs, jumpMs });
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
            logSync("local_play_state", { nextPlaying: false, actualMs });
            callbacksRef.current.onUserPlayStateChange?.(false, actualMs);
          })();
        }, PAUSE_DEBOUNCE_MS);
      }
    },
    [clearPendingPause, videoId],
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
        initialPlayerParams={YOUTUBE_INITIAL_PLAYER_PARAMS}
      />
    </View>
  );
}

export const YoutubeSyncPlayer = React.memo(YoutubeSyncPlayerComponent);
