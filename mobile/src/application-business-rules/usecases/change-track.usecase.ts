import type { TrackChangeInput } from "../repositories";
import { UseCase } from "./usecase";

export type ChangeTrackInput = TrackChangeInput;

/** Advance to the next queued/autoplay track or go back to the previous track in a Music room. */
export type ChangeTrackUseCase = UseCase<ChangeTrackInput, void>;
