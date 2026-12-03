/**
 * Layer 4 (Frameworks & Drivers): HTTP/REST client talking to the unified Node.js server.
 */

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    request_id: string;
  };
}

export class ApiHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiHttpError";
  }
}

export class ApiClient {
  private accessToken: string | null = null;
  private devGuestId: string | null = null;
  private refreshToken: (() => Promise<void>) | null = null;

  constructor(private readonly baseUrl: string = "http://localhost:4000") {}

  setAccessToken(token: string | null): void {
    this.accessToken = token;
  }

  setDevGuestId(guestId: string | null): void {
    this.devGuestId = guestId;
  }

  setTokenRefresher(refresh: () => Promise<void>): void {
    this.refreshToken = refresh;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    return this.send<T>(path, init, true);
  }

  private async send<T>(path: string, init: RequestInit, canRetry: boolean): Promise<T> {
    const token = this.accessToken;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else if (this.devGuestId) {
      headers["x-dev-guest-id"] = this.devGuestId;
    }

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 10000);
    let response: Response;
    let text: string;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: init.signal ?? abort.signal,
      });
      text = await response.text();
    } catch {
      throw new Error(
        abort.signal.aborted
          ? "The server took too long to respond. Please try again."
          : `Unable to connect to server (${this.baseUrl}). Ensure the backend is running and reachable on your Wi-Fi.`,
      );
    } finally {
      clearTimeout(timer);
    }

    const parsed = text ? (JSON.parse(text) as unknown) : {};

    if (!response.ok) {
      const apiErr = parsed as Partial<ApiErrorPayload>;
      if (
        response.status === 401 &&
        apiErr.error?.code === "TOKEN_EXPIRED" &&
        canRetry &&
        token &&
        this.refreshToken &&
        !path.startsWith("/api/v1/auth/")
      ) {
        if (this.accessToken === token) await this.refreshToken();
        if (this.accessToken) return this.send<T>(path, init, false);
      }
      throw new ApiHttpError(
        response.status,
        apiErr.error?.message ?? `Request failed (${response.status})`,
        apiErr.error?.code,
      );
    }
    return parsed as T;
  }
}
