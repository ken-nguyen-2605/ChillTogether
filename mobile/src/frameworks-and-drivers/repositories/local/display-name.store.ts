export interface DisplayNameStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

const DISPLAY_NAME_KEY = "chilltogether.local_display_name";
const LOCAL_GUEST_ID_KEY = "chilltogether.local_guest_id";
const GUEST_ID_PATTERN = /^usr_[a-zA-Z0-9_-]{3,48}$/;

export const MAX_DISPLAY_NAME_LENGTH = 32;

export function normalizeDisplayName(raw: string): string {
  const collapsed = raw.trim().replace(/\s+/g, " ");
  if (!collapsed) {
    throw new Error("Please enter your display name.");
  }
  if (collapsed.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new Error(`Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`);
  }
  return collapsed;
}

function generateGuestId(): string {
  return `usr_guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Layer 4 (Frameworks & Drivers): Local persistence for the user's chosen display name
 * and stable device guest ID (backed by expo-secure-store).
 */
export class DisplayNameStore {
  constructor(private readonly storage: DisplayNameStorage) {}

  async loadDisplayName(): Promise<string | null> {
    try {
      const saved = await this.storage.getItemAsync(DISPLAY_NAME_KEY);
      if (!saved) {
        return null;
      }
      const trimmed = saved.trim().replace(/\s+/g, " ");
      return trimmed ? trimmed.slice(0, MAX_DISPLAY_NAME_LENGTH) : null;
    } catch {
      return null;
    }
  }

  async saveDisplayName(rawName: string): Promise<string> {
    const normalized = normalizeDisplayName(rawName);
    await this.storage.setItemAsync(DISPLAY_NAME_KEY, normalized);
    return normalized;
  }

  async loadOrCreateGuestId(): Promise<string> {
    try {
      const existing = await this.storage.getItemAsync(LOCAL_GUEST_ID_KEY);
      if (existing && GUEST_ID_PATTERN.test(existing)) {
        return existing;
      }
    } catch {
      // Fall through to generate a fresh ID
    }
    const fresh = generateGuestId();
    try {
      await this.storage.setItemAsync(LOCAL_GUEST_ID_KEY, fresh);
    } catch {
      // Non-fatal: still usable for the current session
    }
    return fresh;
  }
}
