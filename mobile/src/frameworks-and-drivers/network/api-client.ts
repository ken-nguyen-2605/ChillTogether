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

export class ApiClient {
  private accessToken: string | null = null;

  constructor(private readonly baseUrl: string = "http://localhost:4000") {}

  setAccessToken(token: string | null): void {
    this.accessToken = token;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    const response = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    const text = await response.text();
    const parsed = text ? (JSON.parse(text) as unknown) : {};

    if (!response.ok) {
      const apiErr = parsed as Partial<ApiErrorPayload>;
      throw new Error(apiErr.error?.message ?? `Request failed (${response.status})`);
    }
    return parsed as T;
  }
}
