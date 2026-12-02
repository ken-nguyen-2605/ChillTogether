import type { RoomSession } from "@enterprise/entities";
import { UseCase } from "./usecase";

export interface JoinRoomByCodeInput {
  inviteCode: string;
}

export interface JoinRoomByCodeOutput {
  session: RoomSession;
  clockOffsetMs: number;
}

/** UC-05: Join an active room via 6-character invite code and sync initial playback. */
export type JoinRoomByCodeUseCase = UseCase<JoinRoomByCodeInput, JoinRoomByCodeOutput>;
