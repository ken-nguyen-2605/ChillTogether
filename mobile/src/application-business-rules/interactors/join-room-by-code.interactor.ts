import { INVITE_CODE_PATTERN } from "@enterprise/entities";
import type { IRoomSyncRepository } from "../repositories";
import {
  JoinRoomByCodeUseCase,
  type JoinRoomByCodeInput,
  type JoinRoomByCodeOutput,
} from "../usecases/join-room-by-code.usecase";

/** UC-05 Interactor: Joins an active room by invite code and triggers UC-06 clock-offset sync. */
export class JoinRoomByCodeInteractor implements JoinRoomByCodeUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: JoinRoomByCodeInput): Promise<JoinRoomByCodeOutput> {
    const normalized = input.inviteCode.trim().toUpperCase();
    if (!INVITE_CODE_PATTERN.test(normalized)) {
      throw new Error("Invite code must be 6 alphanumeric characters.");
    }
    const session = await this.roomRepo.joinRoomByInviteCode(normalized);
    const clockOffsetMs = await this.roomRepo.measureClockOffsetMs().catch(() => 0);
    return { session, clockOffsetMs };
  }
}
