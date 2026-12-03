import type { IRoomSyncRepository, ISongQueueRepository } from "../repositories";
import {
  ChangeRoomTypeUseCase,
  type ChangeRoomTypeInput,
} from "../usecases/change-room-type.usecase";

/** UC-10 Interactor: Switches room mode (MUSIC <-> YOUTUBE) without disconnecting chat. */
export class ChangeRoomTypeInteractor implements ChangeRoomTypeUseCase {
  constructor(
    private readonly roomRepo: IRoomSyncRepository,
    private readonly queueRepo: ISongQueueRepository,
  ) {}

  async execute(input: ChangeRoomTypeInput): Promise<void> {
    await this.roomRepo.switchRoomMode(input.groupId, input.targetMode);
    this.queueRepo.clearCachedQueue(input.groupId);
  }
}
