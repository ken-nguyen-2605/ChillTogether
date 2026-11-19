import type { YoutubeLandscapeChatOption } from '@enterprise/entities';
import type { IAuthRepository } from '../repositories/interfaces';
import { GetYoutubeChatOptionUseCase } from '../usecases/GetYoutubeChatOptionUseCase';

/** UC-11 Interactor: Reads the user's configured YouTube landscape chat mode. */
export class GetYoutubeChatOptionInteractor implements GetYoutubeChatOptionUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async execute(): Promise<YoutubeLandscapeChatOption> {
    // TODO(UC-11): Hydrate preference from local SQLite/SecureStore with Option B fallback.
    return this.authRepo.getYoutubeChatPreference();
  }
}
