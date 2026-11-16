import type { RoomSession } from '@enterprise/entities';
import { UseCase } from './UseCase';

export interface JoinRoomByCodeInput {
  inviteCode: string;
}

/** UC-05: Join an active room via 6-character invite code and sync initial playback. */
export interface JoinRoomByCodeUseCase extends UseCase<JoinRoomByCodeInput, RoomSession> {}
