import type { MediaItem, QueueItem, RoomSession } from '@enterprise/entities';
import { UseCase } from './UseCase';

export interface AddSongToQueueInput {
  session: RoomSession;
  media: MediaItem;
}

/** UC-07: Append a song to the collaborative Music queue (Music mode only). */
export interface AddSongToQueueUseCase extends UseCase<AddSongToQueueInput, QueueItem[]> {}
