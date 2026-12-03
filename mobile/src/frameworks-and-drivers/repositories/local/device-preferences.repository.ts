import type { YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { IPreferencesRepository } from "@application/repositories";

interface DeviceStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
}

const GUEST_ID_KEY = "chilltogether_guest_id";
const YOUTUBE_CHAT_KEY = "chilltogether_yt_landscape_chat";

export class DevicePreferencesRepository implements IPreferencesRepository {
  private guestId: Promise<string> | null = null;
  private youtubeChatOption: YoutubeLandscapeChatOption = "OPTION_A_HIDE_VIDEO";

  constructor(private readonly storage: DeviceStorage) {}

  getGuestId(): Promise<string> {
    if (!this.guestId) {
      this.guestId = this.loadGuestId();
    }
    return this.guestId;
  }

  private async loadGuestId(): Promise<string> {
    try {
      const saved = await this.storage.getItemAsync(GUEST_ID_KEY);
      if (saved && /^guest_[a-z0-9_-]{8,64}$/.test(saved)) return saved;
    } catch {
      // The current app session can still work when device storage is unavailable.
    }
    const id = `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
    await this.storage.setItemAsync(GUEST_ID_KEY, id).catch(() => {});
    return id;
  }

  async getYoutubeChatPreference(): Promise<YoutubeLandscapeChatOption> {
    try {
      const saved = await this.storage.getItemAsync(YOUTUBE_CHAT_KEY);
      if (saved === "OPTION_A_HIDE_VIDEO" || saved === "OPTION_B_AUTO_ROTATE_PORTRAIT") {
        this.youtubeChatOption = saved;
      }
    } catch {
      // Retain the in-memory preference if native storage is unavailable.
    }
    return this.youtubeChatOption;
  }

  async saveYoutubeChatPreference(option: YoutubeLandscapeChatOption): Promise<void> {
    this.youtubeChatOption = option;
    await this.storage.setItemAsync(YOUTUBE_CHAT_KEY, option).catch(() => {});
  }
}
