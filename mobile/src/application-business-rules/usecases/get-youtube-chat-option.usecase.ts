import type { YoutubeLandscapeChatOption } from "@enterprise/entities";
import { UseCase } from "./usecase";

/** UC-11: Retrieve the user's configured YouTube landscape chat preference. */
export type GetYoutubeChatOptionUseCase = UseCase<void, YoutubeLandscapeChatOption>;
