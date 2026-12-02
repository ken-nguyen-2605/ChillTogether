import type { IRoomSyncRepository } from "../repositories";
import type {
  ObserveRoomSyncInput,
  ObserveRoomSyncUseCase,
  RoomSyncSubscription,
} from "../usecases/observe-room-sync.usecase";

/** UC-06 Interactor: Wires real-time playback, connection status, and presence listeners. */
export class ObserveRoomSyncInteractor implements ObserveRoomSyncUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: ObserveRoomSyncInput): Promise<RoomSyncSubscription> {
    const offState = this.roomRepo.subscribePlaybackState(input.groupId, input.onPlaybackState);
    const offConnection = this.roomRepo.subscribeConnectionState(input.onConnectionState);
    const offParticipants = this.roomRepo.subscribeParticipantCount(
      input.groupId,
      input.onParticipantCount,
    );

    return {
      unsubscribe: () => {
        offState();
        offConnection();
        offParticipants();
      },
      leaveRoom: () => {
        offState();
        offConnection();
        offParticipants();
        this.roomRepo.leaveRoom(input.groupId);
      },
    };
  }
}
