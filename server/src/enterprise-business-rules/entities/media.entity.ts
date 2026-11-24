import type { MediaItemDto } from '../../types/contracts.js';

/**
 * Layer 1 (Enterprise Business Rules): Media item entity and default catalog seed.
 */
export type MediaEntity = MediaItemDto;

export const DEFAULT_MEDIA_CATALOG: readonly MediaEntity[] = [
  {
    id: 'm_987654321',
    title: 'Lo-fi Study Beats Mix',
    type: 'SONG',
    stream_url: 'https://cdn.chilltogether.app/hls/m_987654321/master.m3u8',
    hls_url: 'https://cdn.chilltogether.app/hls/m_987654321/master.m3u8',
    duration_ms: 180000,
    thumbnail_url: 'https://picsum.photos/seed/lofi1/300/300',
  },
  {
    id: 'm_987654322',
    title: 'Midnight City (Chill Edit)',
    type: 'SONG',
    stream_url: 'https://cdn.chilltogether.app/hls/m_987654322/master.m3u8',
    hls_url: 'https://cdn.chilltogether.app/hls/m_987654322/master.m3u8',
    duration_ms: 243000,
    thumbnail_url: 'https://picsum.photos/seed/citypop/300/300',
  },
  {
    id: 'yt_dQw4w9WgXcQ',
    title: 'ChillTogether Cozy Night Watch Party',
    type: 'YOUTUBE',
    stream_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    duration_ms: 212000,
    thumbnail_url: 'https://picsum.photos/seed/synth1/480/270',
  },
];
