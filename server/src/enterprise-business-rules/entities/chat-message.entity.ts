import type { ChatMessageDto, MessageType } from '../../types/contracts.js';
import { DomainError } from './domain-error.js';

/**
 * Layer 1 (Enterprise Business Rules): Chat message entity & validation.
 */
export type ChatMessageEntity = ChatMessageDto;

export function assertValidChatMessage(
  clientMessageId?: string,
  content?: string,
  msgType: MessageType = 'TEXT',
): { clientMessageId: string; content: string; msgType: MessageType } {
  const trimmed = content?.trim() ?? '';
  if (!clientMessageId || !trimmed) {
    throw new DomainError(
      400,
      'INVALID_REQUEST',
      'client_message_id and non-empty content are required.',
    );
  }
  return { clientMessageId, content: trimmed, msgType };
}
