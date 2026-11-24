/**
 * Layer 2 (Application Business Rules): Realtime room broadcast port
 * (implemented by Socket.IO locally and API Gateway Management API in Lambda).
 */
export interface IRealtimeBroadcaster {
  broadcastToRoom(groupId: string, event: string, payload: unknown): Promise<void>;
}
