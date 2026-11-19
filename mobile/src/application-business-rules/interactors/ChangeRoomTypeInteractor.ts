import type { IRoomSyncRepository } from '../repositories/interfaces';
import {
  ChangeRoomTypeUseCase,
  type ChangeRoomTypeInput,
} from '../usecases/ChangeRoomTypeUseCase';

/** UC-10 Interactor: Switches room mode (MUSIC <-> YOUTUBE) without disconnecting chat. */
export class ChangeRoomTypeInteractor implements ChangeRoomTypeUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: ChangeRoomTypeInput): Promise<void> {
    // TODO(UC-10): Clear previous player state/song queue locally before switching layout (< 1.0 s).
    await this.roomRepo.switchRoomMode(input.groupId, input.targetMode);
  }
}
