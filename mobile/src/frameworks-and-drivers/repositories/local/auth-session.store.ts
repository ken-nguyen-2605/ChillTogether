import { User } from "@enterprise/entities";
import type { AuthSessionResult } from "@application/repositories";

export interface AuthStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface StoredAuthSession extends AuthSessionResult {
  expiresAtMs: number;
}

export class AuthSessionStore {
  private writes: Promise<void> = Promise.resolve();

  constructor(
    private readonly storage: AuthStorage,
    private readonly key = "chilltogether_auth_session",
  ) {}

  async load(): Promise<StoredAuthSession | null> {
    await this.writes.catch(() => {});
    try {
      const raw = await this.storage.getItemAsync(this.key);
      if (!raw) return null;
      const saved = JSON.parse(raw) as StoredAuthSession;
      if (
        typeof saved.accessToken !== "string" ||
        typeof saved.refreshToken !== "string" ||
        !Number.isFinite(saved.expiresAtMs) ||
        !saved.user?.id
      ) {
        return null;
      }
      return { ...saved, user: new User(saved.user) };
    } catch {
      return null;
    }
  }

  save(session: AuthSessionResult): Promise<void> {
    const value = JSON.stringify({
      ...session,
      expiresAtMs: Date.now() + session.expiresIn * 1000,
    });
    return this.enqueue(() => this.storage.setItemAsync(this.key, value));
  }

  clear(): Promise<void> {
    return this.enqueue(() => this.storage.deleteItemAsync(this.key));
  }

  private enqueue(write: () => Promise<void>): Promise<void> {
    // Keep a pending save from restoring credentials after logout.
    this.writes = this.writes.catch(() => {}).then(write);
    return this.writes;
  }
}
