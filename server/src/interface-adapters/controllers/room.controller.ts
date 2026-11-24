import type { PostMessageRequest, StartSessionRequest } from '../../types/contracts.js';
import type {
  GetRoomMessagesUseCase,
  JoinRoomByCodeUseCase,
  PostChatMessageUseCase,
  StartRoomSessionUseCase,
} from '../../application-business-rules/usecases/index.js';
import type { HttpResponse } from '../presenters/response.presenter.js';

/**
 * Layer 3 (Interface Adapters): Room & chat REST controller.
 */
export class RoomController {
  constructor(
    private readonly startRoomSessionUseCase: StartRoomSessionUseCase,
    private readonly joinRoomByCodeUseCase: JoinRoomByCodeUseCase,
    private readonly postChatMessageUseCase: PostChatMessageUseCase,
    private readonly getRoomMessagesUseCase: GetRoomMessagesUseCase,
  ) {}

  async health(checkStorage: () => Promise<'connected' | 'unconfigured' | 'unreachable'>): Promise<HttpResponse> {
    const storageStatus = await checkStorage();
    return {
      statusCode: 200,
      body: { status: 'ok', service: 'chilltogether-server', database: storageStatus },
    };
  }

  async startSession(input: {
    groupId: string;
    hostUserId: string;
    body: StartSessionRequest;
  }): Promise<HttpResponse> {
    const result = await this.startRoomSessionUseCase.execute(input);
    return { statusCode: 200, body: result };
  }

  async joinByCode(input: { inviteCode?: string }): Promise<HttpResponse> {
    const result = await this.joinRoomByCodeUseCase.execute(input);
    return { statusCode: 200, body: result };
  }

  async postMessage(input: {
    groupId: string;
    senderId: string;
    body: PostMessageRequest;
  }): Promise<HttpResponse> {
    const result = await this.postChatMessageUseCase.execute(input);
    return { statusCode: 201, body: result };
  }

  async listMessages(input: { groupId: string; limit?: number }): Promise<HttpResponse> {
    const messages = await this.getRoomMessagesUseCase.execute(input);
    return { statusCode: 200, body: { messages } };
  }
}
