/**
 * Layer 2 (Application Business Rules): WebSocket connection tracking contract.
 */
export interface WsConnectionRecord {
  connectionId: string;
  userId: string;
  groupId: string | null;
  connectedAtMs: number;
}

export interface IConnectionRepository {
  saveConnection(record: WsConnectionRecord): Promise<void>;
  removeConnection(connectionId: string): Promise<void>;
  getConnection(connectionId: string): Promise<WsConnectionRecord | null>;
  listConnectionsByGroup(groupId: string): Promise<WsConnectionRecord[]>;
}
