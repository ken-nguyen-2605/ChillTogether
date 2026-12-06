import * as SQLite from "expo-sqlite";
import { Platform } from "react-native";
import { keyValueStorage } from "./key-value-storage";

/** Keys cleared by a reset. The device guest ID is kept so server-side identity stays stable. */
const RESETTABLE_KEYS = [
  "chilltogether.local_display_name",
  "chilltogether.theme_preference",
  "chilltogether.recent_media_v1",
] as const;

/**
 * Layer 4 (Frameworks & Drivers): Development helper that wipes the locally stored profile,
 * appearance, recent media, chat cache and recent searches so the onboarding flow shows again.
 * Exposed in the UI only for development builds (`__DEV__`).
 */
export async function resetLocalAppData(): Promise<void> {
  await Promise.all(
    RESETTABLE_KEYS.map((key) => keyValueStorage.deleteItemAsync(key).catch(() => {})),
  );

  if (Platform.OS === "web") return;
  try {
    const db = await SQLite.openDatabaseAsync("chilltogether.db");
    // Tables may not exist yet on a fresh install; ignore those errors per table.
    for (const table of ["messages", "recent_searches"]) {
      await db.execAsync(`DELETE FROM ${table};`).catch(() => {});
    }
  } catch {
    // SQLite unavailable: the key-value reset above is enough to show onboarding again.
  }
}
