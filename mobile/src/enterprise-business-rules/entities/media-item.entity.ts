/**
 * Layer 1 (Enterprise Business Rules): MediaItem entity discriminated by SONG vs YOUTUBE.
 */

export type MediaType = 'SONG' | 'YOUTUBE';

export interface MediaItemProps {
  id: string;
  title: string;
  type: MediaType;
  streamUrl: string;
  durationMs: number;
  thumbnailUrl: string | null;
}

export class MediaItem {
  public readonly id: string;
  public readonly title: string;
  public readonly type: MediaType;
  public readonly streamUrl: string;
  public readonly durationMs: number;
  public readonly thumbnailUrl: string | null;

  constructor(props: MediaItemProps) {
    if (!props.id.trim()) {
      throw new Error('MediaItem id is required.');
    }
    if (props.durationMs < 0) {
      throw new Error('MediaItem durationMs must be non-negative.');
    }
    this.id = props.id;
    this.title = props.title;
    this.type = props.type;
    this.streamUrl = props.streamUrl;
    this.durationMs = props.durationMs;
    this.thumbnailUrl = props.thumbnailUrl;
  }

  /** Songs support collaborative queuing; YouTube items play directly without a queue. */
  public supportsQueue(): boolean {
    return this.type === 'SONG';
  }
}
