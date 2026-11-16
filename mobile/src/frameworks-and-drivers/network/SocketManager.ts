import { io, type Socket } from 'socket.io-client';

/**
 * Layer 4 (Frameworks & Drivers): Socket.IO WSS manager for real-time sync, queue, chat, and mode switches.
 */

export class SocketManager {
  private socket: Socket | null = null;

  constructor(private readonly serverUrl: string = 'http://localhost:4000') {}

  connect(userId: string): Socket {
    if (!this.socket) {
      this.socket = io(this.serverUrl, {
        transports: ['websocket'],
        auth: { userId },
      });
    }
    return this.socket;
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
  }

  emitWithAck<TResponse>(event: string, payload: unknown): Promise<TResponse> {
    return new Promise((resolve, reject) => {
      if (!this.socket) {
        reject(new Error('WebSocket is not connected.'));
        return;
      }
      this.socket.emit(event, payload, (response: TResponse & { error?: { message: string } }) => {
        if (response && typeof response === 'object' && 'error' in response && response.error) {
          reject(new Error(response.error.message));
          return;
        }
        resolve(response);
      });
    });
  }

  on<TPayload>(event: string, listener: (payload: TPayload) => void): () => void {
    this.socket?.on(event, listener);
    return () => {
      this.socket?.off(event, listener);
    };
  }
}
