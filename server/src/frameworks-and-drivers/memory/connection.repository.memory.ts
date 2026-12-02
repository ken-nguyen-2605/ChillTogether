import type {
  IConnectionRepository,
  WsConnectionRecord,
} from '../../application-business-rules/repositories/index.js';

/**
 * Layer 4 (Frameworks & Drivers): In-memory WebSocket connection store for local dev.
 */
export class MemoryConnectionRepository implements IConnectionRepository {
  private readonly connections = new Map<string, WsConnectionRecord>();

  async saveConnection(record: WsConnectionRecord): Promise<void> {
    this.connections.set(record.connectionId, record);
  }

  async removeConnection(connectionId: string): Promise<void> {
    this.connections.delete(connectionId);
  }

  async getConnection(connectionId: string): Promise<WsConnectionRecord | null> {
    return this.connections.get(connectionId) ?? null;
  }

  async listConnectionsByGroup(groupId: string): Promise<WsConnectionRecord[]> {
    return Array.from(this.connections.values()).filter((conn) => conn.groupId === groupId);
  }
}
