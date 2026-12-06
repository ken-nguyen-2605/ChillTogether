import { MediaItem, type MediaType } from "@enterprise/entities";

export interface RecentMediaStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

interface StoredMediaItem {
  id: string;
  title: string;
  type: MediaType;
  streamUrl: string;
  durationMs: number;
  thumbnailUrl: string | null;
}

const RECENT_MEDIA_KEY = "chilltogether.recent_media_v1";
export const MAX_RECENT_MEDIA = 10;

function serializeMedia(item: MediaItem): StoredMediaItem {
  return {
    id: item.id,
    title: item.title,
    type: item.type,
    streamUrl: item.streamUrl,
    durationMs: item.durationMs,
    thumbnailUrl: item.thumbnailUrl,
  };
}

function deserializeMedia(raw: unknown): MediaItem | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Partial<StoredMediaItem>;
  if (
    typeof obj.id !== "string" ||
    typeof obj.title !== "string" ||
    typeof obj.streamUrl !== "string"
  ) {
    return null;
  }
  try {
    return new MediaItem({
      id: obj.id,
      title: obj.title,
      type: obj.type === "YOUTUBE" ? "YOUTUBE" : "SONG",
      streamUrl: obj.streamUrl,
      durationMs: typeof obj.durationMs === "number" && obj.durationMs >= 0 ? obj.durationMs : 0,
      thumbnailUrl: typeof obj.thumbnailUrl === "string" ? obj.thumbnailUrl : null,
    });
  } catch {
    return null;
  }
}

/**
 * Layer 4 (Frameworks & Drivers): Local storage for the 10 latest played/watched
 * songs and YouTube videos shown in the History tab.
 */
export class RecentMediaStore {
  constructor(private readonly storage: RecentMediaStorage) {}

  async loadRecentMedia(): Promise<MediaItem[]> {
    try {
      const raw = await this.storage.getItemAsync(RECENT_MEDIA_KEY);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed
        .map(deserializeMedia)
        .filter((item): item is MediaItem => item !== null)
        .slice(0, MAX_RECENT_MEDIA);
    } catch {
      return [];
    }
  }

  async recordPlayedMedia(media: MediaItem): Promise<MediaItem[]> {
    const existing = await this.loadRecentMedia();
    const next = [media, ...existing.filter((item) => item.id !== media.id)].slice(
      0,
      MAX_RECENT_MEDIA,
    );
    try {
      await this.storage.setItemAsync(RECENT_MEDIA_KEY, JSON.stringify(next.map(serializeMedia)));
    } catch {
      // Non-fatal if local storage is unavailable
    }
    return next;
  }

  async clearRecentMedia(): Promise<void> {
    try {
      await this.storage.deleteItemAsync(RECENT_MEDIA_KEY);
    } catch {
      // Non-fatal
    }
  }
}
