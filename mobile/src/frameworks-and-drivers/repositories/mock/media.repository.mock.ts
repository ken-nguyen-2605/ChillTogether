import { MediaItem } from "@enterprise/entities";
import type { IMediaRepository, MediaDiscoveryResult } from "@application/repositories";
import { fetchYoutubeAutocomplete } from "../../network/youtube-suggest";
import { normalizeForSearch } from "../../ui/utils/text-normalize";

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of IMediaRepository
 * returning sample songs and YouTube videos for offline UI testing.
 */
const MOCK_SONGS: MediaItem[] = [
  new MediaItem({
    id: "song_1",
    title: "Lofi Midnight Study Beats",
    type: "SONG",
    streamUrl: "https://example.com/audio/lofi-midnight.mp3",
    durationMs: 198_000,
    thumbnailUrl: "https://picsum.photos/seed/lofi1/300/300",
  }),
  new MediaItem({
    id: "song_2",
    title: "City Pop Sunset Drive",
    type: "SONG",
    streamUrl: "https://example.com/audio/city-pop.mp3",
    durationMs: 224_000,
    thumbnailUrl: "https://picsum.photos/seed/citypop/300/300",
  }),
  new MediaItem({
    id: "song_3",
    title: "Acoustic Rainy Cafe",
    type: "SONG",
    streamUrl: "https://example.com/audio/acoustic-cafe.mp3",
    durationMs: 175_000,
    thumbnailUrl: "https://picsum.photos/seed/acoustic/300/300",
  }),
  new MediaItem({
    id: "song_4",
    title: "Midnight Jazz & Vinyl Crackle",
    type: "SONG",
    streamUrl: "https://example.com/audio/midnight-jazz.mp3",
    durationMs: 210_000,
    thumbnailUrl: "https://picsum.photos/seed/jazzvinyl/300/300",
  }),
];

const MOCK_YOUTUBE: MediaItem[] = [
  new MediaItem({
    id: "yt_1",
    title: "Chill Synthwave Mix — Neon Skyline (4K)",
    type: "YOUTUBE",
    streamUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    durationMs: 1_800_000,
    thumbnailUrl: "https://picsum.photos/seed/synth1/480/270",
  }),
  new MediaItem({
    id: "yt_2",
    title: "Cozy Fireplace & Jazz Ambience",
    type: "YOUTUBE",
    streamUrl: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
    durationMs: 3_600_000,
    thumbnailUrl: "https://picsum.photos/seed/jazz2/480/270",
  }),
  new MediaItem({
    id: "yt_3",
    title: "Lofi Hip Hop Radio — Beats to Study/Relax To",
    type: "YOUTUBE",
    streamUrl: "https://www.youtube.com/watch?v=5qap5aO4i9A",
    durationMs: 2_700_000,
    thumbnailUrl: "https://picsum.photos/seed/lofiyt/480/270",
  }),
];

export class MockMediaRepository implements IMediaRepository {
  async searchUnifiedCatalog(query: string): Promise<MediaDiscoveryResult> {
    const normalized = normalizeForSearch(query);
    if (!normalized) {
      return {
        topResult: MOCK_SONGS[0] ?? MOCK_YOUTUBE[0] ?? null,
        songs: MOCK_SONGS,
        youtube: MOCK_YOUTUBE,
      };
    }

    const filterItems = (items: MediaItem[]): MediaItem[] =>
      items.filter((item) => normalizeForSearch(item.title).includes(normalized));

    const songs = filterItems(MOCK_SONGS);
    const youtube = filterItems(MOCK_YOUTUBE);
    const allMatches = [...songs, ...youtube];
    const prefixMatch = allMatches.find((item) =>
      normalizeForSearch(item.title).startsWith(normalized),
    );

    return {
      topResult: prefixMatch ?? songs[0] ?? youtube[0] ?? null,
      songs,
      youtube,
    };
  }

  async getSearchSuggestions(query: string): Promise<string[]> {
    const normalized = normalizeForSearch(query);
    if (!normalized) {
      return [];
    }

    const localMatches = [...MOCK_SONGS, ...MOCK_YOUTUBE]
      .filter((item) => normalizeForSearch(item.title).includes(normalized))
      .map((item) => item.title);

    const remoteSuggestions = await fetchYoutubeAutocomplete(query, 8);
    const seen = new Set<string>();
    const merged: string[] = [];

    for (const candidate of [...remoteSuggestions, ...localMatches]) {
      const key = candidate.trim().toLowerCase();
      if (key && !seen.has(key)) {
        seen.add(key);
        merged.push(candidate.trim());
      }
      if (merged.length >= 8) {
        break;
      }
    }

    return merged;
  }
}
