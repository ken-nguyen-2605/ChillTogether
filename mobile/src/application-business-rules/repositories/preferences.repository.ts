import type { YoutubeLandscapeChatOption } from "@enterprise/entities";

export interface IPreferencesRepository {
  getYoutubeChatPreference(): Promise<YoutubeLandscapeChatOption>;
  saveYoutubeChatPreference(option: YoutubeLandscapeChatOption): Promise<void>;
}
