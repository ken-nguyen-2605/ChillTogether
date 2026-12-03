import type {
  ChatSendPayload,
  ControlActionPayload,
  QueueAddPayload,
  QueueReorderPayload,
  RoomJoinPayload,
  RoomModeSwitchPayload,
  SyncPingPayload,
  TrackChangePayload,
} from '../../types/contracts.js';
import type {
  HandleChatSendUseCase,
  HandlePlaybackControlUseCase,
  HandleQueueAddUseCase,
  HandleQueueReorderUseCase,
  HandleRoomJoinUseCase,
  HandleRoomModeSwitchUseCase,
  HandleRoomPresenceUseCase,
  HandleSyncPingUseCase,
  HandleTrackChangeUseCase,
} from '../../application-business-rules/usecases/index.js';

/**
 * Layer 3 (Interface Adapters): Realtime WebSocket / Socket.IO controller.
 */
export class RealtimeController {
  constructor(
    private readonly handleRoomJoinUseCase: HandleRoomJoinUseCase,
    private readonly handleRoomPresenceUseCase: HandleRoomPresenceUseCase,
    private readonly handlePlaybackControlUseCase: HandlePlaybackControlUseCase,
    private readonly handleQueueAddUseCase: HandleQueueAddUseCase,
    private readonly handleQueueReorderUseCase: HandleQueueReorderUseCase,
    private readonly handleChatSendUseCase: HandleChatSendUseCase,
    private readonly handleRoomModeSwitchUseCase: HandleRoomModeSwitchUseCase,
    private readonly handleSyncPingUseCase: HandleSyncPingUseCase,
    private readonly handleTrackChangeUseCase?: HandleTrackChangeUseCase,
  ) {}

  handleSyncPing(payload: SyncPingPayload) {
    return this.handleSyncPingUseCase.execute(payload);
  }

  handleRoomJoin(userId: string, payload: RoomJoinPayload) {
    return this.handleRoomJoinUseCase.execute({ userId, payload });
  }

  handleRoomPresence(groupId: string, activeParticipantCount: number) {
    return this.handleRoomPresenceUseCase.execute({ groupId, activeParticipantCount });
  }

  handlePlaybackControl(userId: string, payload: ControlActionPayload) {
    return this.handlePlaybackControlUseCase.execute({ userId, payload });
  }

  handleQueueAdd(userId: string, payload: QueueAddPayload) {
    return this.handleQueueAddUseCase.execute({ userId, payload });
  }

  handleQueueReorder(payload: QueueReorderPayload) {
    return this.handleQueueReorderUseCase.execute({ payload });
  }

  handleChatSend(userId: string, payload: ChatSendPayload) {
    return this.handleChatSendUseCase.execute({ userId, payload });
  }

  handleRoomModeSwitch(userId: string, payload: RoomModeSwitchPayload) {
    return this.handleRoomModeSwitchUseCase.execute({ userId, payload });
  }

  handleTrackChange(userId: string, payload: TrackChangePayload) {
    if (!this.handleTrackChangeUseCase) {
      throw new Error('Track change handler is not configured.');
    }
    return this.handleTrackChangeUseCase.execute({ userId, payload });
  }
}
