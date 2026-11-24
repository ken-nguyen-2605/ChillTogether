import type { YoutubeLandscapeChatOption } from "@enterprise/entities";
import { UseCase } from "./usecase";

export interface SetYoutubeChatOptionInput {
  option: YoutubeLandscapeChatOption;
}

/** UC-11: Persist the user's default YouTube landscape chat behavior (Option A or B). */
export type SetYoutubeChatOptionUseCase = UseCase<SetYoutubeChatOptionInput, void>;
