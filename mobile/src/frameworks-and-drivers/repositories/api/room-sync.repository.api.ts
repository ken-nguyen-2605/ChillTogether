import type { MediaItem, RoomMode, RoomSession } from "@enterprise/entities";
import type { IRoomSyncRepository, PlaybackControlInput } from "@application/repositories";
import { mapSessionDtoToEntity, type RawSessionDto } from "@interface/mappers/dto-mappers";
import { ApiClient } from "../../network/api-client";
import { SocketManager } from "../../network/socket-manager";

/**
 * Layer 4 (Frameworks & Drivers): API + Socket.IO implementation of IRoomSyncRepository.
 */
export class ApiRoomSyncRepository implements IRoomSyncRepository {
  constructor(
    private readonly api: ApiClient,
    private readonly socket: SocketManager,
  ) {}

  async createRoomWithMedia(groupId: string, media: MediaItem): Promise<RoomSession> {
    const dto = await this.api.request<RawSessionDto>(`/api/v1/groups/${groupId}/session/start`, {
      method: "POST",
      body: JSON.stringify({
        media_id: media.id,
        session_type: media.type === "YOUTUBE" ? "YOUTUBE" : "MUSIC",
        initial_position_ms: 0,
        permission_mode: "HOST_ONLY",
      }),
    });
    const session = mapSessionDtoToEntity(dto);
    this.socket.connect(session.hostUserId);
    await this.socket.emitWithAck("room:join", { group_id: session.groupId });
    return session;
  }

  async joinRoomByInviteCode(inviteCode: string): Promise<RoomSession> {
    const dto = await this.api.request<RawSessionDto>("/api/v1/rooms/join", {
      method: "POST",
      body: JSON.stringify({ invite_code: inviteCode }),
    });
    const session = mapSessionDtoToEntity(dto);
    this.socket.connect(session.hostUserId);
    await this.socket.emitWithAck("room:join", {
      group_id: session.groupId,
      invite_code: session.inviteCode,
    });
    return session;
  }

  async emitPlaybackControl(input: PlaybackControlInput): Promise<void> {
    await this.socket.emitWithAck("session:control_action", {
      group_id: input.groupId,
      action: input.action,
      target_position_ms: input.targetPositionMs,
      client_sent_at_ms: Date.now(),
    });
  }

  async switchRoomMode(groupId: string, targetMode: RoomMode): Promise<void> {
    await this.socket.emitWithAck("room:mode_switch", {
      group_id: groupId,
      target_mode: targetMode,
    });
  }

  async copyInviteCodeToClipboard(_inviteCode: string): Promise<void> {
    // Platform clipboard/share sheet hook wired when Expo Clipboard/Share is mounted.
  }
}
