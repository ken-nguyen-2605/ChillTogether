import type { ChatMessage } from '@enterprise/entities';
import type { IChatRepository } from '../repositories/interfaces';
import {
  SendChatMessageUseCase,
  type SendChatMessageInput,
} from '../usecases/SendChatMessageUseCase';

/** UC-09 Interactor: Sends a live room chat message with idempotent retry support. */
export class SendChatMessageInteractor implements SendChatMessageUseCase {
  constructor(private readonly chatRepo: IChatRepository) {}

  async execute(input: SendChatMessageInput): Promise<ChatMessage> {
    // TODO(UC-09): Queue PENDING message in SQLite when offline and flush on reconnect.
    if (!input.content.trim()) {
      throw new Error('Message content cannot be empty.');
    }
    return this.chatRepo.sendMessage(
      input.groupId,
      input.content.trim(),
      input.msgType ?? 'TEXT',
    );
  }
}
