import type { IPreferencesRepository } from "../repositories";
import {
  SetYoutubeChatOptionUseCase,
  type SetYoutubeChatOptionInput,
} from "../usecases/set-youtube-chat-option.usecase";

/** UC-11 Interactor: Persists Option A (hide video) or Option B (auto-rotate portrait). */
export class SetYoutubeChatOptionInteractor implements SetYoutubeChatOptionUseCase {
  constructor(private readonly preferencesRepo: IPreferencesRepository) {}

  async execute(input: SetYoutubeChatOptionInput): Promise<void> {
    await this.preferencesRepo.saveYoutubeChatPreference(input.option);
  }
}
