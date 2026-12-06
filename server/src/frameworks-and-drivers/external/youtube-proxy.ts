import type { MediaItemDto } from "../../types/contracts.js";

interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

const CACHE_TTL_MS = 5 * 60_000;
const searchCache = new Map<string, CacheEntry<MediaItemDto[]>>();
const suggestionCache = new Map<string, CacheEntry<string[]>>();

function getCached<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
): T | null {
  const entry = cache.get(key);
  if (!entry) {
    return null;
  }
  if (entry.expiresAtMs < Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  maxSize: number,
): void {
  if (cache.size >= maxSize) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, { value, expiresAtMs: Date.now() + CACHE_TTL_MS });
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function parseIso8601DurationToMs(iso?: string): number {
  if (!iso) {
    return 0;
  }
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!match) {
    return 0;
  }
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return (hours * 3600 + minutes * 60 + seconds) * 1000;
}

interface YoutubeSearchApiResponse {
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;
}

interface YoutubeVideosApiResponse {
  items?: Array<{
    id?: string;
    snippet?: {
      title?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
    contentDetails?: { duration?: string };
  }>;
}

/** Results per call. search.list costs 100 quota units whatever maxResults is (max 50). */
const YOUTUBE_PAGE_SIZE = 25;

/**
 * Fetches trending YouTube videos (all categories) for discovery and the empty Watch Party search
 * in a single call (videos.list?chart=mostPopular, 1 quota unit). Set YOUTUBE_REGION_CODE (e.g.
 * "VN") to localise the chart. Uses a 5-minute TTL cache and returns [] on failure.
 */
export async function getTrendingYoutubeVideos(
  apiKey: string,
  maxResults = YOUTUBE_PAGE_SIZE,
): Promise<MediaItemDto[]> {
  if (!apiKey) {
    return [];
  }

  const regionCode = (process.env.YOUTUBE_REGION_CODE ?? "")
    .trim()
    .toUpperCase();
  const cacheKey = `__trending__:${regionCode}:${maxResults}`;
  const cached = getCached(searchCache, cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const params = new URLSearchParams({
      part: "snippet,contentDetails",
      chart: "mostPopular",
      maxResults: String(maxResults),
      key: apiKey,
    });
    if (regionCode) {
      params.set("regionCode", regionCode);
    }
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?${params.toString()}`,
      {
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!res.ok) {
      return [];
    }

    const data = (await res.json()) as YoutubeVideosApiResponse;
    const mapped: MediaItemDto[] = (data.items ?? [])
      .filter((item) => Boolean(item.id))
      .map((item) => {
        const videoId = item.id!;
        const thumbs = item.snippet?.thumbnails;
        return {
          id: `yt_${videoId}`,
          title: decodeHtmlEntities(item.snippet?.title ?? "YouTube Video"),
          type: "YOUTUBE",
          stream_url: `https://www.youtube.com/watch?v=${videoId}`,
          duration_ms: parseIso8601DurationToMs(item.contentDetails?.duration),
          thumbnail_url:
            thumbs?.high?.url ??
            thumbs?.medium?.url ??
            thumbs?.default?.url ??
            null,
        };
      });

    setCached(searchCache, cacheKey, mapped, 100);
    return mapped;
  } catch {
    return [];
  }
}

/**
 * Queries YouTube Data API v3 for videos and resolves their durations in one batched call.
 * Uses a 5-minute in-memory TTL cache and returns [] gracefully on failure.
 */
export async function searchYoutubeVideos(
  query: string,
  apiKey: string,
  maxResults = YOUTUBE_PAGE_SIZE,
): Promise<MediaItemDto[]> {
  const normalized = query.trim().toLowerCase();
  if (!normalized || !apiKey) {
    return [];
  }

  const cacheKey = `${normalized}:${maxResults}`;
  const cached = getCached(searchCache, cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const searchParams = new URLSearchParams({
      part: "snippet",
      type: "video",
      maxResults: String(maxResults),
      q: query.trim(),
      key: apiKey,
    });
    const searchRes = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${searchParams.toString()}`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (!searchRes.ok) {
      return [];
    }

    const searchData = (await searchRes.json()) as YoutubeSearchApiResponse;
    const rawItems = (searchData.items ?? []).filter((item) =>
      Boolean(item.id?.videoId),
    );
    if (rawItems.length === 0) {
      setCached(searchCache, cacheKey, [], 100);
      return [];
    }

    const videoIds = rawItems.map((item) => item.id!.videoId!).join(",");
    const durationByVideoId = new Map<string, number>();

    try {
      const videosParams = new URLSearchParams({
        part: "contentDetails",
        id: videoIds,
        key: apiKey,
      });
      const videosRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?${videosParams.toString()}`,
        { signal: AbortSignal.timeout(4000) },
      );
      if (videosRes.ok) {
        const videosData = (await videosRes.json()) as YoutubeVideosApiResponse;
        for (const video of videosData.items ?? []) {
          if (video.id) {
            durationByVideoId.set(
              video.id,
              parseIso8601DurationToMs(video.contentDetails?.duration),
            );
          }
        }
      }
    } catch {
      // Duration lookup is best-effort; fallback to 0 ms if it fails.
    }

    const mapped: MediaItemDto[] = rawItems.map((item) => {
      const videoId = item.id!.videoId!;
      const thumbs = item.snippet?.thumbnails;
      return {
        id: `yt_${videoId}`,
        title: decodeHtmlEntities(item.snippet?.title ?? "YouTube Video"),
        type: "YOUTUBE",
        stream_url: `https://www.youtube.com/watch?v=${videoId}`,
        duration_ms: durationByVideoId.get(videoId) ?? 0,
        thumbnail_url:
          thumbs?.high?.url ??
          thumbs?.medium?.url ??
          thumbs?.default?.url ??
          null,
      };
    });

    setCached(searchCache, cacheKey, mapped, 100);
    return mapped;
  } catch {
    return [];
  }
}

/**
 * Fetches live YouTube autocomplete suggestions from suggestqueries.google.com
 * with a 5-minute TTL cache and 1.5s timeout.
 */
export async function fetchYoutubeSuggestions(
  query: string,
  maxResults = 8,
): Promise<string[]> {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [];
  }

  const cached = getCached(suggestionCache, normalized);
  if (cached) {
    return cached.slice(0, maxResults);
  }

  try {
    const params = new URLSearchParams({
      client: "firefox",
      ds: "yt",
      q: query.trim(),
    });
    const res = await fetch(
      `https://suggestqueries.google.com/complete/search?${params.toString()}`,
      { signal: AbortSignal.timeout(1500) },
    );
    if (!res.ok) {
      return [];
    }

    const parsed = (await res.json()) as unknown;
    const rawList =
      Array.isArray(parsed) && Array.isArray(parsed[1]) ? parsed[1] : [];
    const suggestions = rawList
      .filter(
        (entry): entry is string =>
          typeof entry === "string" && entry.trim().length > 0,
      )
      .map((entry) => entry.trim())
      .slice(0, maxResults);

    setCached(suggestionCache, normalized, suggestions, 200);
    return suggestions;
  } catch {
    return [];
  }
}
