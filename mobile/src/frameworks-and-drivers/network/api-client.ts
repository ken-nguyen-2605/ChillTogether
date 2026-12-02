import { NativeModules, Platform, TurboModuleRegistry } from "react-native";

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

interface SourceCodeSpec {
  getConstants?: () => { scriptURL?: string };
  scriptURL?: string;
}

function getMetroHost(): string | null {
  try {
    const turboSourceCode = TurboModuleRegistry.get("SourceCode") as SourceCodeSpec | null;
    const legacySourceCode = (NativeModules as { SourceCode?: SourceCodeSpec })?.SourceCode;
    const scriptUrl =
      turboSourceCode?.getConstants?.()?.scriptURL ??
      turboSourceCode?.scriptURL ??
      legacySourceCode?.getConstants?.()?.scriptURL ??
      legacySourceCode?.scriptURL;

    if (!scriptUrl) {
      return null;
    }

    const match = /^[a-z][a-z0-9+.-]*:\/\/([^/:?#]+)/i.exec(scriptUrl);
    const host = match?.[1] ?? null;
    if (!host || host === "localhost" || host === "127.0.0.1") {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}

/**
 * On physical devices running Expo Go, `localhost` points to the phone itself.
 * When `configuredUrl` uses localhost/127.0.0.1, automatically replace its host
 * with Metro's LAN IP (from SourceCode.scriptURL) or 10.0.2.2 on Android emulator.
 */
export function resolveApiBaseUrl(configuredUrl: string): string {
  const trimmed = configuredUrl.trim().replace(/\/$/, "");
  const match = /^(https?:\/\/)(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.exec(trimmed);
  if (!match) {
    return trimmed;
  }

  const [, protocol, , port = "", path = ""] = match;
  const metroHost = getMetroHost();
  if (metroHost) {
    return `${protocol}${metroHost}${port}${path}`;
  }

  if (Platform.OS === "android") {
    return `${protocol}10.0.2.2${port}${path}`;
  }

  return trimmed;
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

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    } catch {
      throw new Error(
        `Unable to connect to server (${this.baseUrl}). Ensure the backend is running and reachable on your Wi-Fi.`,
      );
    }

    const text = await response.text();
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
