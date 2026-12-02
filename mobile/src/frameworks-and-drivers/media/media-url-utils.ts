import { DRIFT_CORRECTION_THRESHOLD_MS } from "@enterprise/entities";

/**
 * Layer 4 (Frameworks & Drivers): Pure media URL parsing and drift-calculation helpers
 * shared by YouTube iframe and Expo Audio synchronized player adapters.
 */

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

/** Extracts an 11-character YouTube video ID from a watch/short/embed URL or `yt_<id>` media ID. */
export function extractYoutubeVideoId(
  streamUrl?: string | null,
  mediaId?: string | null,
): string | null {
  if (streamUrl) {
    const trimmed = streamUrl.trim();
    const patterns = [
      /[?&]v=([A-Za-z0-9_-]{11})/,
      /youtu\.be\/([A-Za-z0-9_-]{11})/,
      /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/,
      /youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/,
      /youtube\.com\/live\/([A-Za-z0-9_-]{11})/,
    ];
    for (const pattern of patterns) {
      const match = pattern.exec(trimmed);
      if (match?.[1] && YOUTUBE_ID_REGEX.test(match[1])) {
        return match[1];
      }
    }
  }

  if (mediaId) {
    const stripped = mediaId.startsWith("yt_") ? mediaId.slice(3) : mediaId;
    if (YOUTUBE_ID_REGEX.test(stripped)) {
      return stripped;
    }
  }

  return null;
}

/** Checks whether a stream URL looks like a real loadable HTTP/HTTPS audio stream. */
export function isPlayableAudioUrl(streamUrl?: string | null): boolean {
  if (!streamUrl) {
    return false;
  }
  const trimmed = streamUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  // Skip known placeholder domains used in offline mock catalogs so native audio avoids error loops.
  if (trimmed.includes("://example.com/") || trimmed.includes("://cdn.chilltogether.app/")) {
    return false;
  }
  return true;
}

export interface ExpectedPositionParams {
  isPlaying: boolean;
  playbackPositionMs: number;
  serverTimestampMs: number;
  durationMs: number;
  clockOffsetMs: number;
  nowMs?: number;
}

/** Projects the authoritative room playback position at `nowMs` compensated by `clockOffsetMs`. */
export function computeExpectedPlaybackPositionMs({
  isPlaying,
  playbackPositionMs,
  serverTimestampMs,
  durationMs,
  clockOffsetMs,
  nowMs = Date.now(),
}: ExpectedPositionParams): number {
  const base = Math.max(0, playbackPositionMs);
  const elapsed = isPlaying ? Math.max(0, nowMs + clockOffsetMs - serverTimestampMs) : 0;
  const projected = base + elapsed;
  return durationMs > 0 ? Math.min(projected, durationMs) : projected;
}

/** Returns true when absolute drift exceeds the 300 ms correction threshold (<= 500 ms SLA). */
export function shouldCorrectDrift(expectedMs: number, actualMs: number): boolean {
  return Math.abs(expectedMs - actualMs) > DRIFT_CORRECTION_THRESHOLD_MS;
}
