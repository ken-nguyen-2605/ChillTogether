import type { IRoomSyncRepository } from "../repositories";
import type { ChangeTrackInput, ChangeTrackUseCase } from "../usecases/change-track.usecase";

export class ChangeTrackInteractor implements ChangeTrackUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: ChangeTrackInput): Promise<void> {
    if (!this.roomRepo.changeTrack) {
      return;
    }
    await this.roomRepo.changeTrack(input);
  }
}
