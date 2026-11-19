import { INVITE_CODE_PATTERN, type RoomSession } from '@enterprise/entities';
import type { IRoomSyncRepository } from '../repositories/interfaces';
import {
  JoinRoomByCodeUseCase,
  type JoinRoomByCodeInput,
} from '../usecases/JoinRoomByCodeUseCase';

/** UC-05 Interactor: Joins an active room by invite code and syncs initial timestamp (UC-06). */
export class JoinRoomByCodeInteractor implements JoinRoomByCodeUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: JoinRoomByCodeInput): Promise<RoomSession> {
    // TODO(UC-05): Validate invite code, handle ROOM_NOT_FOUND, and align initial clock offset.
    const normalized = input.inviteCode.trim().toUpperCase();
    if (!INVITE_CODE_PATTERN.test(normalized)) {
      throw new Error('Invite code must be 6 alphanumeric characters.');
    }
    return this.roomRepo.joinRoomByInviteCode(normalized);
  }
}
