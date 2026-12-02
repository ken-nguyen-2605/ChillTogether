import type { MediaItem, RoomMode, RoomSession } from "@enterprise/entities";
import type {
  IRoomSyncRepository,
  PlaybackControlInput,
  RealtimeConnectionState,
  RoomPlaybackStateEvent,
} from "@application/repositories";
import { mapSessionDtoToEntity, type RawSessionDto } from "@interface/mappers/dto-mappers";
import { ApiClient } from "../../network/api-client";
import { SocketManager } from "../../network/socket-manager";

interface RawStateUpdatedPayload {
  group_id: string;
  triggered_by: string;
  action: "PLAY" | "PAUSE" | "SEEK";
  is_playing: boolean;
  playback_position_ms: number;
  server_timestamp_ms: number;
  active_participant_count?: number;
}

interface RawRoomJoinAck {
  ok: true;
  group_id: string;
  sync_state: RawStateUpdatedPayload | null;
}

interface RawParticipantsUpdatedPayload {
  group_id: string;
  active_participant_count: number;
}

function mapRawStateUpdate(raw: RawStateUpdatedPayload): RoomPlaybackStateEvent {
  return {
    groupId: raw.group_id,
    triggeredBy: raw.triggered_by,
    action: raw.action,
    isPlaying: raw.is_playing,
    playbackPositionMs: raw.playback_position_ms,
    serverTimestampMs: raw.server_timestamp_ms,
    activeParticipantCount: raw.active_participant_count,
  };
}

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
    let session = mapSessionDtoToEntity(dto);
    try {
      await this.socket.ensureConnected(session.hostUserId);
      const joinAck = await this.socket.emitWithAck<RawRoomJoinAck>("room:join", {
        group_id: session.groupId,
      });
      if (joinAck?.sync_state) {
        session = session.withPlaybackState({
          isPlaying: joinAck.sync_state.is_playing,
          playbackPositionMs: joinAck.sync_state.playback_position_ms,
          serverTimestampMs: joinAck.sync_state.server_timestamp_ms,
          activeParticipantCount: joinAck.sync_state.active_participant_count,
        });
      }
    } catch {
      // Allow entering the room in cache/recovery mode if WebSocket handshake drops.
    }
    return session;
  }

  async joinRoomByInviteCode(inviteCode: string): Promise<RoomSession> {
    const dto = await this.api.request<RawSessionDto>("/api/v1/rooms/join", {
      method: "POST",
      body: JSON.stringify({ invite_code: inviteCode }),
    });
    let session = mapSessionDtoToEntity(dto);
    try {
      await this.socket.ensureConnected(session.hostUserId);
      const joinAck = await this.socket.emitWithAck<RawRoomJoinAck>("room:join", {
        group_id: session.groupId,
        invite_code: session.inviteCode,
      });
      if (joinAck?.sync_state) {
        session = session.withPlaybackState({
          isPlaying: joinAck.sync_state.is_playing,
          playbackPositionMs: joinAck.sync_state.playback_position_ms,
          serverTimestampMs: joinAck.sync_state.server_timestamp_ms,
          activeParticipantCount: joinAck.sync_state.active_participant_count,
        });
      }
    } catch {
      // Allow entering the room in cache/recovery mode if WebSocket handshake drops.
    }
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

  async measureClockOffsetMs(): Promise<number> {
    return this.socket.measureClockOffsetMs(3);
  }

  async requestRoomSync(
    groupId: string,
    inviteCode?: string,
  ): Promise<RoomPlaybackStateEvent | null> {
    await this.socket.ensureConnected();
    const ack = await this.socket.emitWithAck<RawRoomJoinAck>("room:join", {
      group_id: groupId,
      ...(inviteCode ? { invite_code: inviteCode } : {}),
    });
    return ack?.sync_state ? mapRawStateUpdate(ack.sync_state) : null;
  }

  subscribePlaybackState(
    groupId: string,
    listener: (event: RoomPlaybackStateEvent) => void,
  ): () => void {
    return this.socket.on<RawStateUpdatedPayload>("session:state_updated", (raw) => {
      if (raw.group_id === groupId) {
        listener(mapRawStateUpdate(raw));
      }
    });
  }

  subscribeConnectionState(listener: (state: RealtimeConnectionState) => void): () => void {
    return this.socket.onConnectionStateChange(listener);
  }

  subscribeParticipantCount(groupId: string, listener: (count: number) => void): () => void {
    return this.socket.on<RawParticipantsUpdatedPayload>("room:participants_updated", (raw) => {
      if (raw.group_id === groupId) {
        listener(Math.max(1, raw.active_participant_count));
      }
    });
  }

  leaveRoom(groupId: string): void {
    void this.socket.emitWithAck("room:leave", { group_id: groupId }).catch(() => {
      // Ignore leave ack errors when already disconnected.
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
