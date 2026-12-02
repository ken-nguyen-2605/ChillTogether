import type { RealtimeConnectionState, RoomPlaybackStateEvent } from "../repositories";
import { UseCase } from "./usecase";

export interface ObserveRoomSyncInput {
  groupId: string;
  onPlaybackState: (event: RoomPlaybackStateEvent) => void;
  onConnectionState: (state: RealtimeConnectionState) => void;
  onParticipantCount: (count: number) => void;
}

export interface RoomSyncSubscription {
  unsubscribe: () => void;
  leaveRoom: () => void;
}

/** UC-06: Subscribe to live playback state broadcasts, connection health, and room presence. */
export type ObserveRoomSyncUseCase = UseCase<ObserveRoomSyncInput, RoomSyncSubscription>;
