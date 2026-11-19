import type { MediaItem, RoomSession } from '@enterprise/entities';
import { UseCase } from './usecase';

export interface AutoCreateRoomInput {
  groupId: string;
  selectedMedia: MediaItem;
}

/** UC-03 / UC-04: Play selected media and automatically provision a synchronized room. */
export interface AutoCreateRoomUseCase extends UseCase<AutoCreateRoomInput, RoomSession> {}
