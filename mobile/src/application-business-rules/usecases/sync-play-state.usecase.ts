import type { PlaybackControlInput } from '../repositories';
import { UseCase } from './usecase';

export type SyncPlayStateInput = PlaybackControlInput;

/** UC-06: Synchronize play, pause, and seek actions across room participants. */
export interface SyncPlayStateUseCase extends UseCase<SyncPlayStateInput, void> {}
