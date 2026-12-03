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
  constructor(
    private readonly baseUrl: string = "http://localhost:4000",
    private readonly guestId?: string,
  ) {}

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.guestId) {
      headers["X-Guest-Id"] = this.guestId;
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
      throw new ApiHttpError(
        response.status,
        apiErr.error?.message ?? `Request failed (${response.status})`,
        apiErr.error?.code,
      );
    }
    return parsed as T;
  }
}
