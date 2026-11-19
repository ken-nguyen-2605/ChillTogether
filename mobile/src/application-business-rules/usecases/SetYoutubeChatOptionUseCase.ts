import type { YoutubeLandscapeChatOption } from '@enterprise/entities';
import { UseCase } from './UseCase';

export interface SetYoutubeChatOptionInput {
  option: YoutubeLandscapeChatOption;
}

/** UC-11: Persist the user's default YouTube landscape chat behavior (Option A or B). */
export interface SetYoutubeChatOptionUseCase
  extends UseCase<SetYoutubeChatOptionInput, void> {}
