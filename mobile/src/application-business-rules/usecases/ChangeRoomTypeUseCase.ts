import type { RoomMode } from '@enterprise/entities';
import { UseCase } from './UseCase';

export interface ChangeRoomTypeInput {
  groupId: string;
  targetMode: RoomMode;
}

/** UC-10: Switch active room mode between MUSIC and YOUTUBE. */
export interface ChangeRoomTypeUseCase extends UseCase<ChangeRoomTypeInput, void> {}
