import { io, type Socket } from "socket.io-client";
import type { RealtimeConnectionState } from "@application/repositories";

/**
 * Layer 4 (Frameworks & Drivers): Socket.IO WSS manager for real-time sync, queue, chat,
 * clock-offset measurement, and connection health tracking.
 */

interface SyncPongPayload {
  client_sent_at_ms: number;
  server_received_at_ms: number;
  server_sent_at_ms: number;
}

const DEFAULT_ACK_TIMEOUT_MS = 5000;
/** Grace period before a transient drop/connect_error is surfaced as CONNECTION_LOST. */
const CONNECTION_LOST_GRACE_MS = 3000;

export class SocketManager {
  private socket: Socket | null = null;
  private lastGuestId: string | null = null;
  private connectionState: RealtimeConnectionState = "SYNCING";
  private hadDrop = false;
  private lostTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly connectionListeners = new Set<(state: RealtimeConnectionState) => void>();
  private readonly eventListeners = new Map<string, Set<(payload: unknown) => void>>();

  constructor(private readonly serverUrl: string = "http://localhost:4000") {}

  getConnectionState(): RealtimeConnectionState {
    return this.connectionState;
  }

  connect(guestId: string): Socket {
    if (this.lastGuestId !== guestId && this.socket) this.disconnect();
    this.lastGuestId = guestId;
    if (this.socket) {
      if (!this.socket.connected) {
        this.requestState("SYNCING");
        this.socket.connect();
      }
      return this.socket;
    }

    this.setConnectionState("SYNCING");
    const socket = io(this.serverUrl, {
      transports: ["websocket"],
      auth: { guestId },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    socket.on("connect", () => {
      this.requestState("CONNECTED");
    });

    socket.on("disconnect", () => {
      this.requestState("CONNECTION_LOST");
    });

    socket.on("connect_error", () => {
      this.requestState("CONNECTION_LOST");
    });

    socket.io.on("reconnect_attempt", () => {
      this.requestState("SYNCING");
    });

    socket.io.on("reconnect", () => {
      this.requestState("CONNECTED");
    });

    for (const [event, listeners] of this.eventListeners.entries()) {
      for (const listener of listeners) {
        socket.on(event, listener);
      }
    }

    this.socket = socket;
    return socket;
  }

  async ensureConnected(guestId?: string, timeoutMs = DEFAULT_ACK_TIMEOUT_MS): Promise<Socket> {
    const identity = guestId ?? this.lastGuestId;
    if (!identity) throw new Error("Open a room before connecting.");
    const socket = this.connect(identity);
    if (socket.connected) {
      return socket;
    }

    return new Promise<Socket>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        this.requestState("CONNECTION_LOST");
        reject(new Error("WebSocket connection timed out."));
      }, timeoutMs);

      const onConnect = () => {
        cleanup();
        resolve(socket);
      };

      const onError = (err: Error) => {
        cleanup();
        this.requestState("CONNECTION_LOST");
        reject(err);
      };

      const cleanup = () => {
        clearTimeout(timer);
        socket.off("connect", onConnect);
        socket.off("connect_error", onError);
      };

      socket.on("connect", onConnect);
      socket.on("connect_error", onError);
    });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.cancelPendingLost();
    this.setConnectionState("CONNECTION_LOST");
  }

  emitWithAck<TResponse>(
    event: string,
    payload: unknown,
    timeoutMs = DEFAULT_ACK_TIMEOUT_MS,
  ): Promise<TResponse> {
    return new Promise((resolve, reject) => {
      if (!this.socket) {
        reject(new Error("WebSocket is not connected."));
        return;
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`Socket event "${event}" timed out.`));
        }
      }, timeoutMs);

      this.socket.emit(event, payload, (response: TResponse & { error?: { message: string } }) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        if (response && typeof response === "object" && "error" in response && response.error) {
          reject(new Error(response.error.message));
          return;
        }
        resolve(response);
      });
    });
  }

  /**
   * Measures server-minus-client wall-clock offset using NTP-style ping/pong sampling
   * and returns the offset from the lowest-RTT sample so playback stays within <= 500 ms drift.
   */
  async measureClockOffsetMs(samples = 3): Promise<number> {
    if (!this.socket?.connected) {
      return 0;
    }

    let bestRtt = Number.POSITIVE_INFINITY;
    let bestOffset = 0;

    for (let i = 0; i < samples; i += 1) {
      const t0 = Date.now();
      try {
        const pong = await this.emitWithAck<SyncPongPayload>(
          "sync:ping",
          { client_sent_at_ms: t0 },
          2500,
        );
        const t3 = Date.now();
        const rtt = Math.max(0, t3 - t0);
        const t1 = pong.server_received_at_ms;
        const t2 = pong.server_sent_at_ms;
        const offset = Math.round((t1 - t0 + (t2 - t3)) / 2);
        if (rtt < bestRtt) {
          bestRtt = rtt;
          bestOffset = offset;
        }
      } catch {
        break;
      }
    }

    return bestOffset;
  }

  on<TPayload>(event: string, listener: (payload: TPayload) => void): () => void {
    const wrapped = listener as (payload: unknown) => void;
    let set = this.eventListeners.get(event);
    if (!set) {
      set = new Set();
      this.eventListeners.set(event, set);
    }
    set.add(wrapped);
    this.socket?.on(event, wrapped);

    return () => {
      set?.delete(wrapped);
      if (set && set.size === 0) {
        this.eventListeners.delete(event);
      }
      this.socket?.off(event, wrapped);
    };
  }

  onConnectionStateChange(listener: (state: RealtimeConnectionState) => void): () => void {
    this.connectionListeners.add(listener);
    listener(this.connectionState);
    return () => {
      this.connectionListeners.delete(listener);
    };
  }

  /**
   * Debounced state transitions: CONNECTED applies immediately; CONNECTION_LOST only after a grace
   * period (so a quick reconnect never flashes the offline banner); SYNCING never overrides an
   * already-surfaced CONNECTION_LOST (reconnect retries are silent until they succeed).
   */
  private requestState(next: RealtimeConnectionState): void {
    if (next === "CONNECTED") {
      this.cancelPendingLost();
      if (this.hadDrop && this.connectionState === "CONNECTED") {
        // Quick reconnect inside the grace window: the new socket has no room membership, so emit a
        // synchronous LOST->CONNECTED pair to make listeners re-join/resync (no visible flicker).
        this.setConnectionState("CONNECTION_LOST");
      }
      this.hadDrop = false;
      this.setConnectionState("CONNECTED");
      return;
    }
    this.hadDrop = true;
    if (next === "CONNECTION_LOST") {
      if (this.connectionState === "CONNECTION_LOST" || this.lostTimer) {
        return;
      }
      this.lostTimer = setTimeout(() => {
        this.lostTimer = null;
        if (!this.socket?.connected) {
          this.setConnectionState("CONNECTION_LOST");
        }
      }, CONNECTION_LOST_GRACE_MS);
      return;
    }
    if (this.connectionState === "CONNECTION_LOST") {
      return;
    }
    this.setConnectionState(next);
  }

  private cancelPendingLost(): void {
    if (this.lostTimer) {
      clearTimeout(this.lostTimer);
      this.lostTimer = null;
    }
  }

  private setConnectionState(next: RealtimeConnectionState): void {
    if (this.connectionState === next) {
      return;
    }
    this.connectionState = next;
    for (const listener of this.connectionListeners) {
      listener(next);
    }
  }
}
