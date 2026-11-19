/**
 * Layer 1 (Enterprise Business Rules): Chronological group chat message entity.
 */

export type ChatMessageType = 'TEXT' | 'SYSTEM' | 'REACTION';
export type MessageSyncStatus = 'PENDING' | 'SENT' | 'FAILED';

export interface ChatMessageProps {
  id: string;
  clientMessageId: string;
  groupId: string;
  senderId: string;
  content: string;
  msgType: ChatMessageType;
  createdAt: string;
  syncStatus?: MessageSyncStatus;
}

export class ChatMessage {
  public readonly id: string;
  public readonly clientMessageId: string;
  public readonly groupId: string;
  public readonly senderId: string;
  public readonly content: string;
  public readonly msgType: ChatMessageType;
  public readonly createdAt: string;
  public readonly syncStatus: MessageSyncStatus;

  constructor(props: ChatMessageProps) {
    if (!props.content.trim()) {
      throw new Error('ChatMessage content cannot be empty.');
    }
    this.id = props.id;
    this.clientMessageId = props.clientMessageId;
    this.groupId = props.groupId;
    this.senderId = props.senderId;
    this.content = props.content.trim();
    this.msgType = props.msgType;
    this.createdAt = props.createdAt;
    this.syncStatus = props.syncStatus ?? 'SENT';
  }
}
