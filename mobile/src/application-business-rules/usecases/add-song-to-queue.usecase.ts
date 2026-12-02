import type { MediaItem, QueueItem, RoomSession } from "@enterprise/entities";
import { UseCase } from "./usecase";

export interface AddSongToQueueInput {
  session: RoomSession;
  media: MediaItem;
  requesterId?: string;
}

/** UC-07: Append a song to the collaborative Music queue (Music mode only). */
export type AddSongToQueueUseCase = UseCase<AddSongToQueueInput, QueueItem[]>;
