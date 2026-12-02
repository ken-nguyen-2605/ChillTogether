import type { RoomPlaybackStateEvent } from "../repositories";
import { UseCase } from "./usecase";

export interface ResyncRoomInput {
  groupId: string;
  inviteCode?: string;
}

export interface ResyncRoomOutput {
  clockOffsetMs: number;
  state: RoomPlaybackStateEvent | null;
}

/** UC-06: Measure server clock offset and fetch authoritative playback state to recover sync. */
export type ResyncRoomUseCase = UseCase<ResyncRoomInput, ResyncRoomOutput>;
