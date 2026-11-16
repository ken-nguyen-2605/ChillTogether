import type { IAuthRepository } from '../repositories/interfaces';
import {
  SetYoutubeChatOptionUseCase,
  type SetYoutubeChatOptionInput,
} from '../usecases/SetYoutubeChatOptionUseCase';

/** UC-11 Interactor: Persists Option A (hide video) or Option B (auto-rotate portrait). */
export class SetYoutubeChatOptionInteractor implements SetYoutubeChatOptionUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(input: SetYoutubeChatOptionInput): Promise<void> {
    // TODO(UC-11): Persist option locally and notify active Watch Party presenter immediately.
    await this.authRepo.saveYoutubeChatPreference(input.option);
  }
}
