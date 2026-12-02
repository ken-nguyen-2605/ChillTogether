import type { MediaItemDto } from '../../types/contracts.js';
import { DEFAULT_MEDIA_CATALOG } from '../../enterprise-business-rules/entities/index.js';
import type { IMusicProvider } from '../../application-business-rules/services/index.js';
import { searchYoutubeVideos } from './youtube-proxy.js';

export interface MergedMediaSearchResult {
  items: MediaItemDto[];
  fetchedItems: MediaItemDto[];
}

export interface SearchMergedMediaParams {
  query: string;
  typeFilter?: string;
  youtubeApiKey: string;
  musicProvider: IMusicProvider;
}

/**
 * Layer 4 shared helper: runs pluggable music provider + YouTube search in parallel
 * and merges with local fallback catalog entries when live song results are empty.
 */
export async function searchMergedMediaCatalog({
  query,
  typeFilter,
  youtubeApiKey,
  musicProvider,
}: SearchMergedMediaParams): Promise<MergedMediaSearchResult> {
  const rawQuery = query.trim();
  const normalized = rawQuery.toLowerCase();
  const filterType = (typeFilter ?? '').trim().toUpperCase();

  const localFiltered = DEFAULT_MEDIA_CATALOG.filter((item) => {
    const matchesQuery = !normalized || item.title.toLowerCase().includes(normalized);
    const matchesType = !filterType || item.type === filterType;
    return matchesQuery && matchesType;
  });

  const localSongs = localFiltered.filter((item) => item.type === 'SONG' || item.type === 'AUDIO');
  const localYoutube = localFiltered.filter(
    (item) => item.type === 'YOUTUBE' || item.type === 'VIDEO',
  );

  const wantsSongs = !filterType || filterType === 'SONG' || filterType === 'AUDIO';
  const wantsYoutube =
    Boolean(rawQuery && youtubeApiKey) &&
    (!filterType || filterType === 'YOUTUBE' || filterType === 'VIDEO');

  const [liveSongs, liveYoutube] = await Promise.all([
    wantsSongs
      ? rawQuery
        ? musicProvider.searchSongs(rawQuery)
        : musicProvider.getTrendingSongs()
      : Promise.resolve<MediaItemDto[]>([]),
    wantsYoutube
      ? searchYoutubeVideos(rawQuery, youtubeApiKey)
      : Promise.resolve<MediaItemDto[]>([]),
  ]);

  const songs = liveSongs.length > 0 ? liveSongs : localSongs;
  const seenYoutubeIds = new Set(liveYoutube.map((item) => item.id));
  const youtube = [...liveYoutube, ...localYoutube.filter((item) => !seenYoutubeIds.has(item.id))];

  return {
    items: [...songs, ...youtube],
    fetchedItems: [...liveSongs, ...liveYoutube],
  };
}
