import { NativeModules, Platform, TurboModuleRegistry } from "react-native";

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
    if (!scriptUrl) return null;
    const host = /^[a-z][a-z0-9+.-]*:\/\/([^/:?#]+)/i.exec(scriptUrl)?.[1] ?? null;
    return host === "localhost" || host === "127.0.0.1" ? null : host;
  } catch {
    return null;
  }
}

/** Resolve localhost to Metro's LAN host for Expo Go, or the Android emulator host. */
export function resolveApiBaseUrl(configuredUrl: string): string {
  const trimmed = configuredUrl.trim().replace(/\/$/, "");
  const match = /^(https?:\/\/)(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.exec(trimmed);
  if (!match) return trimmed;
  const [, protocol, , port = "", path = ""] = match;
  const metroHost = getMetroHost();
  if (metroHost) return `${protocol}${metroHost}${port}${path}`;
  return Platform.OS === "android" ? `${protocol}10.0.2.2${port}${path}` : trimmed;
}
