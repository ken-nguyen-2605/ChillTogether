import type { YoutubeLandscapeChatOption } from '@enterprise/entities';
import { UseCase } from './UseCase';

/** UC-11: Retrieve the user's configured YouTube landscape chat preference. */
export interface GetYoutubeChatOptionUseCase
  extends UseCase<void, YoutubeLandscapeChatOption> {}
