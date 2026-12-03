import type { MediaItem, RoomMode, RoomSession } from "@enterprise/entities";
import type {
  InviteShareOutcome,
  IRoomSyncRepository,
  PlaybackControlInput,
  RealtimeConnectionState,
  RoomPlaybackStateEvent,
  ShareInviteCodePayload,
  TrackChangeInput,
} from "@application/repositories";
import {
  mapMediaDtoToEntity,
  mapSessionDtoToEntity,
  type RawMediaDto,
  type RawSessionDto,
} from "@interface/mappers/dto-mappers";
import { ApiClient, ApiHttpError } from "../../network/api-client";
import { SocketManager } from "../../network/socket-manager";
import {
  copyTextToNativeClipboard,
  openNativeInviteShareSheet,
} from "../../platform/invite-share.driver";

interface RawStateUpdatedPayload {
  group_id: string;
  triggered_by: string;
  action: "PLAY" | "PAUSE" | "SEEK";
  is_playing: boolean;
  playback_position_ms: number;
  server_timestamp_ms: number;
  active_participant_count?: number;
  session_type?: string;
  current_media?: RawMediaDto | null;
}

interface RawModeSwitchedPayload {
  group_id: string;
  session_type: RoomMode;
  triggered_by: string;
  server_timestamp_ms: number;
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
    mode: raw.session_type ? (raw.session_type === "MUSIC" ? "MUSIC" : "YOUTUBE") : undefined,
    currentMedia:
      raw.current_media === undefined
        ? undefined
        : raw.current_media
          ? mapMediaDtoToEntity(raw.current_media)
          : null,
  };
}

export class ApiRoomSyncRepository implements IRoomSyncRepository {
  constructor(
    private readonly api: ApiClient,
    private readonly socket: SocketManager,
    private readonly guestId: string,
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
      await this.socket.ensureConnected(this.guestId);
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
    } catch {}
    return session;
  }

  async joinRoomByInviteCode(inviteCode: string): Promise<RoomSession> {
    let dto: RawSessionDto;
    try {
      dto = await this.api.request<RawSessionDto>("/api/v1/rooms/join", {
        method: "POST",
        body: JSON.stringify({ invite_code: inviteCode }),
      });
    } catch (err) {
      if (err instanceof ApiHttpError && (err.status === 404 || err.code === "ROOM_NOT_FOUND")) {
        throw new Error("Room not found or session ended.");
      }
      throw err;
    }

    let session = mapSessionDtoToEntity(dto);
    try {
      await this.socket.ensureConnected(this.guestId, 1200);
      const joinAck = await this.socket.emitWithAck<RawRoomJoinAck>(
        "room:join",
        {
          group_id: session.groupId,
          invite_code: session.inviteCode,
        },
        1200,
      );
      if (joinAck?.sync_state) {
        session = session.withPlaybackState({
          isPlaying: joinAck.sync_state.is_playing,
          playbackPositionMs: joinAck.sync_state.playback_position_ms,
          serverTimestampMs: joinAck.sync_state.server_timestamp_ms,
          activeParticipantCount: joinAck.sync_state.active_participant_count,
        });
      }
    } catch {}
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

  async changeTrack(input: TrackChangeInput): Promise<void> {
    await this.socket.emitWithAck("session:change_track", {
      group_id: input.groupId,
      direction: input.direction,
      ...(input.expectedMediaId ? { expected_media_id: input.expectedMediaId } : {}),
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
    const offPlayback = this.socket.on<RawStateUpdatedPayload>("session:state_updated", (raw) => {
      if (raw.group_id === groupId) {
        listener(mapRawStateUpdate(raw));
      }
    });
    const offMode = this.socket.on<RawModeSwitchedPayload>("room:mode_switched", (raw) => {
      if (raw.group_id === groupId) {
        listener({
          groupId,
          mode: raw.session_type,
          currentMedia: null,
          triggeredBy: raw.triggered_by,
          action: "PAUSE",
          isPlaying: false,
          playbackPositionMs: 0,
          serverTimestampMs: raw.server_timestamp_ms,
        });
      }
    });
    return () => {
      offPlayback();
      offMode();
    };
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
    void this.socket.emitWithAck("room:leave", { group_id: groupId }).catch(() => {});
  }

  async switchRoomMode(groupId: string, targetMode: RoomMode): Promise<void> {
    if (this.socket.getConnectionState() !== "CONNECTED") {
      throw new Error("Reconnect to the room before switching modes.");
    }
    await this.socket.emitWithAck("room:mode_switch", {
      group_id: groupId,
      target_mode: targetMode,
    });
  }

  async copyInviteCodeToClipboard(inviteCode: string): Promise<boolean> {
    return copyTextToNativeClipboard(inviteCode);
  }

  async shareInviteCode(payload: ShareInviteCodePayload): Promise<InviteShareOutcome> {
    return openNativeInviteShareSheet(payload);
  }
}
