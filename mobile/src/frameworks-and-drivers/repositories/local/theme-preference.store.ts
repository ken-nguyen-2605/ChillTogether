export type ThemePreference = "light" | "dark";

export const DEFAULT_THEME_PREFERENCE: ThemePreference = "dark";

interface ThemePreferenceStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
}

const THEME_PREFERENCE_KEY = "chilltogether.theme_preference";

/** Layer 4 (Frameworks & Drivers): Persists the light/dark appearance choice on the device. */
export class ThemePreferenceStore {
  constructor(private readonly storage: ThemePreferenceStorage) {}

  async load(): Promise<ThemePreference> {
    try {
      const saved = await this.storage.getItemAsync(THEME_PREFERENCE_KEY);
      return saved === "light" || saved === "dark" ? saved : DEFAULT_THEME_PREFERENCE;
    } catch {
      return DEFAULT_THEME_PREFERENCE;
    }
  }

  async save(preference: ThemePreference): Promise<void> {
    await this.storage.setItemAsync(THEME_PREFERENCE_KEY, preference).catch(() => {});
  }
}
