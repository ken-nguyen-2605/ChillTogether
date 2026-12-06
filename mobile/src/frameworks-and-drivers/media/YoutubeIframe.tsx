import React, { forwardRef, useEffect, useImperativeHandle } from "react";
import {
  PlayerState,
  YoutubeView,
  useYouTubeEvent,
  useYouTubePlayer,
} from "react-native-youtube-bridge";

/**
 * Thin adapter over `react-native-youtube-bridge` (works on iOS, Android and web) that
 * exposes the small subset of the `react-native-youtube-iframe` API used by YoutubeSyncPlayer.
 */

export enum PLAYER_STATES {
  UNSTARTED = "unstarted",
  ENDED = "ended",
  PLAYING = "playing",
  PAUSED = "paused",
  BUFFERING = "buffering",
  VIDEO_CUED = "video cued",
}

export type PlayerDimension = number | `${number}%`;

export interface YoutubeIframeRef {
  getCurrentTime: () => Promise<number>;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  play: () => void;
  pause: () => void;
}

export interface InitialPlayerParams {
  controls?: boolean;
  rel?: boolean;
  iv_load_policy?: number;
}

interface YoutubeIframeProps {
  /** Pixels, or a percentage of the parent (lets layout animations resize the player natively). */
  width: PlayerDimension;
  height: PlayerDimension;
  videoId: string;
  play: boolean;
  onReady?: () => void;
  onChangeState?: (state: PLAYER_STATES) => void;
  onError?: (error: string) => void;
  initialPlayerParams?: InitialPlayerParams;
}

function mapState(state: PlayerState): PLAYER_STATES {
  switch (state) {
    case PlayerState.ENDED:
      return PLAYER_STATES.ENDED;
    case PlayerState.PLAYING:
      return PLAYER_STATES.PLAYING;
    case PlayerState.PAUSED:
      return PLAYER_STATES.PAUSED;
    case PlayerState.BUFFERING:
      return PLAYER_STATES.BUFFERING;
    case 5 as PlayerState:
      return PLAYER_STATES.VIDEO_CUED;
    default:
      return PLAYER_STATES.UNSTARTED;
  }
}

function YoutubeIframeInner(
  {
    width,
    height,
    videoId,
    play,
    onReady,
    onChangeState,
    onError,
    initialPlayerParams,
  }: YoutubeIframeProps,
  ref: React.ForwardedRef<YoutubeIframeRef>,
): React.JSX.Element {
  const player = useYouTubePlayer(videoId, {
    controls: initialPlayerParams?.controls ?? true,
    rel: initialPlayerParams?.rel ?? false,
    playsinline: true,
  });

  useImperativeHandle(
    ref,
    () => ({
      getCurrentTime: async () => (await player.getCurrentTime()) ?? 0,
      seekTo: (seconds: number, allowSeekAhead?: boolean) => {
        void player.seekTo(seconds, allowSeekAhead);
      },
      play: () => {
        void player.play();
      },
      pause: () => {
        void player.pause();
      },
    }),
    [player],
  );

  useYouTubeEvent(player, "ready", () => onReady?.(), [onReady]);
  useYouTubeEvent(player, "stateChange", (state) => onChangeState?.(mapState(state)), [
    onChangeState,
  ]);
  useYouTubeEvent(player, "error", (err) => onError?.(err.message), [onError]);

  useEffect(() => {
    if (play) {
      void player.play();
    } else {
      void player.pause();
    }
  }, [play, player]);

  return <YoutubeView player={player} width={width} height={height} />;
}

const YoutubeIframe = forwardRef(YoutubeIframeInner);
export default YoutubeIframe;
