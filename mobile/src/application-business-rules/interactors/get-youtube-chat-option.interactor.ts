import type { YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { IPreferencesRepository } from "../repositories";
import { GetYoutubeChatOptionUseCase } from "../usecases/get-youtube-chat-option.usecase";

/** UC-11 Interactor: Reads the user's configured YouTube landscape chat mode. */
export class GetYoutubeChatOptionInteractor implements GetYoutubeChatOptionUseCase {
  constructor(private readonly preferencesRepo: IPreferencesRepository) {}

  async execute(): Promise<YoutubeLandscapeChatOption> {
    return this.preferencesRepo.getYoutubeChatPreference();
  }
}
