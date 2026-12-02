import type { IRoomSyncRepository } from "../repositories";
import type {
  ResyncRoomInput,
  ResyncRoomOutput,
  ResyncRoomUseCase,
} from "../usecases/resync-room.usecase";

/** UC-06 Interactor: Re-measures clock offset and fetches authoritative room playback snapshot. */
export class ResyncRoomInteractor implements ResyncRoomUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: ResyncRoomInput): Promise<ResyncRoomOutput> {
    const [clockOffsetMs, state] = await Promise.all([
      this.roomRepo.measureClockOffsetMs().catch(() => 0),
      this.roomRepo.requestRoomSync(input.groupId, input.inviteCode),
    ]);
    return { clockOffsetMs, state };
  }
}
