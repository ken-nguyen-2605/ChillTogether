import type { ChatMessageDto, MessageType } from '../../types/contracts.js';
import { DomainError } from './domain-error.js';

/**
 * Layer 1 (Enterprise Business Rules): Chat message entity & validation.
 */
export type ChatMessageEntity = ChatMessageDto;

export const MAX_CHAT_MESSAGE_LENGTH = 1000;
const VALID_MESSAGE_TYPES = new Set<MessageType>(['TEXT', 'SYSTEM', 'REACTION']);

export function assertValidChatMessage(
  clientMessageId?: string,
  content?: string,
  msgType: MessageType = 'TEXT',
  senderName?: string,
): { clientMessageId: string; content: string; msgType: MessageType; senderName?: string } {
  const trimmedId = clientMessageId?.trim() ?? '';
  const trimmed = content?.trim() ?? '';
  if (!trimmedId || trimmedId.length > 128 || !trimmed) {
    throw new DomainError(
      400,
      'INVALID_REQUEST',
      'client_message_id and non-empty content are required.',
    );
  }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new DomainError(
      400,
      'INVALID_REQUEST',
      `Message content must be ${MAX_CHAT_MESSAGE_LENGTH} characters or fewer.`,
    );
  }
  if (!VALID_MESSAGE_TYPES.has(msgType)) {
    throw new DomainError(
      400,
      'INVALID_REQUEST',
      'msg_type must be TEXT, SYSTEM, or REACTION.',
    );
  }
  const trimmedName = senderName?.trim();
  return {
    clientMessageId: trimmedId,
    content: trimmed,
    msgType,
    ...(trimmedName ? { senderName: trimmedName.slice(0, 64) } : {}),
  };
}
