import type { RoomSession } from '@enterprise/entities';
import type { IRoomSyncRepository } from '../repositories/interfaces';
import {
  AutoCreateRoomUseCase,
  type AutoCreateRoomInput,
} from '../usecases/AutoCreateRoomUseCase';

/** UC-03 / UC-04 Interactor: Auto-provisions a synchronized room when media playback starts. */
export class AutoCreateRoomInteractor implements AutoCreateRoomUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: AutoCreateRoomInput): Promise<RoomSession> {
    // TODO(UC-03/UC-04): Start playback immediately (< 1.0 s) and attach 6-char invite code.
    return this.roomRepo.createRoomWithMedia(input.groupId, input.selectedMedia);
  }
}
