import type { MediaItemDto } from "../../types/contracts.js";
import type { IMusicProvider } from "../../application-business-rules/services/index.js";

const DEFAULT_AUDIUS_API_BASE_URL = "https://api.audius.co/v1";
const DEFAULT_APP_NAME = "ChillTogether";
const DEFAULT_LIMIT = 25;
const REQUEST_TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const AUDIUS_ID_PREFIX = "aud_";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface AudiusUser {
  name?: string;
}

interface AudiusArtwork {
  "150x150"?: string;
  "480x480"?: string;
  "1000x1000"?: string;
}

interface AudiusAccess {
  stream?: boolean;
}

interface AudiusStreamInfo {
  url?: string;
}

interface AudiusTrack {
  id?: string;
  title?: string;
  duration?: number;
  is_streamable?: boolean;
  access?: AudiusAccess;
  stream?: AudiusStreamInfo;
  artwork?: AudiusArtwork | null;
  user?: AudiusUser | null;
}

interface AudiusListResponse {
  data?: AudiusTrack[];
}

interface AudiusSingleResponse {
  data?: AudiusTrack | AudiusTrack[];
}

export interface AudiusMusicProviderOptions {
  baseUrl?: string;
  appName?: string;
  timeoutMs?: number;
}

/**
 * Fallback no-op music provider when external music integration is disabled
 * (e.g., `MUSIC_PROVIDER=none`).
 */
export class NoopMusicProvider implements IMusicProvider {
  readonly providerName = "none";

  async searchSongs(): Promise<MediaItemDto[]> {
    return [];
  }

  async getTrendingSongs(): Promise<MediaItemDto[]> {
    return [];
  }

  async getSongById(): Promise<MediaItemDto | null> {
    return null;
  }
}

/**
 * Layer 4 (Frameworks & Drivers): Audius REST API v1 music provider.
 * Uses each track's direct `stream.url` (verified byte-range audio/mpeg host)
 * rather than generic `/tracks/{id}/stream` redirects that may hit degraded nodes.
 */
export class AudiusMusicProvider implements IMusicProvider {
  readonly providerName = "audius";

  private readonly baseUrl: string;
  private readonly appName: string;
  private readonly timeoutMs: number;
  private readonly listCache = new Map<string, CacheEntry<MediaItemDto[]>>();
  private readonly trackCache = new Map<
    string,
    CacheEntry<MediaItemDto | null>
  >();

  constructor(options: AudiusMusicProviderOptions = {}) {
    const rawBase = (options.baseUrl ?? DEFAULT_AUDIUS_API_BASE_URL).trim();
    this.baseUrl = (rawBase || DEFAULT_AUDIUS_API_BASE_URL).replace(/\/+$/, "");
    this.appName =
      (options.appName ?? DEFAULT_APP_NAME).trim() || DEFAULT_APP_NAME;
    this.timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  }

  async searchSongs(
    query: string,
    maxResults = DEFAULT_LIMIT,
  ): Promise<MediaItemDto[]> {
    const cleaned = query.trim();
    if (!cleaned) {
      return this.getTrendingSongs(maxResults);
    }

    const limit = normalizeLimit(maxResults);
    const cacheKey = `search:${cleaned.toLowerCase()}:${limit}`;
    const cached = getCachedValue(this.listCache, cacheKey);
    if (cached) {
      return cached;
    }

    const fetchLimit = Math.min(limit * 2, 30);
    const url = new URL(`${this.baseUrl}/tracks/search`);
    url.searchParams.set("query", cleaned);
    url.searchParams.set("limit", String(fetchLimit));
    url.searchParams.set("app_name", this.appName);

    const tracks = await this.fetchTrackList(url);
    const items = tracks
      .map(mapAudiusTrackToMediaItem)
      .filter((item): item is MediaItemDto => item !== null)
      .slice(0, limit);

    setCachedValue(this.listCache, cacheKey, items);
    this.cacheIndividualTracks(items);
    return items;
  }

  async getTrendingSongs(maxResults = DEFAULT_LIMIT): Promise<MediaItemDto[]> {
    const limit = normalizeLimit(maxResults);
    const cacheKey = `trending:${limit}`;
    const cached = getCachedValue(this.listCache, cacheKey);
    if (cached) {
      return cached;
    }

    const fetchLimit = Math.min(limit * 2, 30);
    const url = new URL(`${this.baseUrl}/tracks/trending`);
    url.searchParams.set("limit", String(fetchLimit));
    url.searchParams.set("app_name", this.appName);

    const tracks = await this.fetchTrackList(url);
    const items = tracks
      .map(mapAudiusTrackToMediaItem)
      .filter((item): item is MediaItemDto => item !== null)
      .slice(0, limit);

    setCachedValue(this.listCache, cacheKey, items);
    this.cacheIndividualTracks(items);
    return items;
  }

  async getSongById(mediaId: string): Promise<MediaItemDto | null> {
    if (!mediaId.startsWith(AUDIUS_ID_PREFIX)) {
      return null;
    }

    const rawId = mediaId.slice(AUDIUS_ID_PREFIX.length).trim();
    if (!rawId) {
      return null;
    }

    const cached = getCachedValue(this.trackCache, mediaId);
    if (cached !== undefined) {
      return cached;
    }

    const url = new URL(`${this.baseUrl}/tracks/${encodeURIComponent(rawId)}`);
    url.searchParams.set("app_name", this.appName);

    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) {
        if (res.status !== 404) {
          console.warn(
            `[audius-provider] track lookup failed HTTP ${res.status} for ${mediaId}`,
          );
        }
        return null;
      }

      const body = (await res.json()) as AudiusSingleResponse;
      const track = Array.isArray(body.data) ? body.data[0] : body.data;
      const mapped = track ? mapAudiusTrackToMediaItem(track) : null;
      setCachedValue(this.trackCache, mediaId, mapped);
      return mapped;
    } catch (error) {
      console.warn(
        `[audius-provider] track lookup error for ${mediaId}:`,
        error,
      );
      return null;
    }
  }

  private async fetchTrackList(url: URL): Promise<AudiusTrack[]> {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) {
        console.warn(
          `[audius-provider] request failed HTTP ${res.status}: ${url.pathname}`,
        );
        return [];
      }

      const body = (await res.json()) as AudiusListResponse;
      return Array.isArray(body.data) ? body.data : [];
    } catch (error) {
      console.warn(`[audius-provider] fetch failed (${url.pathname}):`, error);
      return [];
    }
  }

  private cacheIndividualTracks(items: MediaItemDto[]): void {
    for (const item of items) {
      setCachedValue(this.trackCache, item.id, item);
    }
  }
}

function normalizeLimit(maxResults: number): number {
  if (!Number.isFinite(maxResults)) {
    return DEFAULT_LIMIT;
  }
  return Math.max(1, Math.min(25, Math.floor(maxResults)));
}

function mapAudiusTrackToMediaItem(track: AudiusTrack): MediaItemDto | null {
  const id = track.id?.trim();
  const title = track.title?.trim();
  const streamUrl = track.stream?.url?.trim();

  if (
    !id ||
    !title ||
    track.is_streamable === false ||
    track.access?.stream === false ||
    !streamUrl ||
    (!streamUrl.startsWith("https://") && !streamUrl.startsWith("http://"))
  ) {
    return null;
  }

  const artistName = track.user?.name?.trim();
  const displayTitle = formatDisplayTitle(title, artistName);
  const durationSeconds =
    typeof track.duration === "number" && Number.isFinite(track.duration)
      ? track.duration
      : 0;
  const thumbnailUrl = extractThumbnailUrl(track.artwork);

  return {
    id: `${AUDIUS_ID_PREFIX}${id}`,
    title: displayTitle,
    type: "SONG",
    stream_url: streamUrl,
    hls_url: streamUrl,
    duration_ms: Math.max(0, Math.round(durationSeconds * 1000)),
    thumbnail_url: thumbnailUrl,
  };
}

function formatDisplayTitle(title: string, artistName?: string): string {
  if (!artistName) {
    return title;
  }
  if (title.toLowerCase().includes(artistName.toLowerCase())) {
    return title;
  }
  return `${title} — ${artistName}`;
}

function extractThumbnailUrl(artwork?: AudiusArtwork | null): string | null {
  const candidate =
    artwork?.["480x480"]?.trim() ||
    artwork?.["150x150"]?.trim() ||
    artwork?.["1000x1000"]?.trim();
  if (!candidate) {
    return null;
  }
  if (candidate.startsWith("https://") || candidate.startsWith("http://")) {
    return candidate;
  }
  return null;
}

function getCachedValue<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
): T | undefined {
  const entry = cache.get(key);
  if (!entry) {
    return undefined;
  }
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCachedValue<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
): void {
  cache.set(key, {
    value,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}
