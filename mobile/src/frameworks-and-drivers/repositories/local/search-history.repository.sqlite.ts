import * as SQLite from "expo-sqlite";
import type { ISearchHistoryRepository } from "@application/repositories";
import { LOCAL_SQLITE_DDL, MAX_RECENT_SEARCHES } from "../../storage/local-sqlite-schema";

/**
 * Layer 4 (Frameworks & Drivers): Local SQLite-backed implementation of ISearchHistoryRepository
 * with an in-memory fallback when native SQLite is unavailable.
 */
export class SqliteSearchHistoryRepository implements ISearchHistoryRepository {
  private dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
  private memoryFallback: string[] = [];
  private useMemoryFallback = false;

  private async getDb(): Promise<SQLite.SQLiteDatabase | null> {
    if (this.useMemoryFallback) {
      return null;
    }
    if (!this.dbPromise) {
      this.dbPromise = (async () => {
        const db = await SQLite.openDatabaseAsync("chilltogether.db");
        await db.execAsync(LOCAL_SQLITE_DDL.join("\n"));
        return db;
      })();
    }
    try {
      return await this.dbPromise;
    } catch {
      this.useMemoryFallback = true;
      return null;
    }
  }

  async getRecentSearches(limit = MAX_RECENT_SEARCHES): Promise<string[]> {
    const db = await this.getDb();
    if (!db) {
      return this.memoryFallback.slice(0, limit);
    }
    const rows = await db.getAllAsync<{ query: string }>(
      "SELECT query FROM recent_searches ORDER BY searched_at DESC LIMIT ?;",
      limit,
    );
    return rows.map((row) => row.query);
  }

  async saveRecentSearch(query: string): Promise<void> {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }

    const db = await this.getDb();
    if (!db) {
      const normalized = trimmed.toLowerCase();
      this.memoryFallback = [
        trimmed,
        ...this.memoryFallback.filter((item) => item.toLowerCase() !== normalized),
      ].slice(0, MAX_RECENT_SEARCHES);
      return;
    }

    const now = Date.now();
    await db.runAsync("DELETE FROM recent_searches WHERE LOWER(query) = LOWER(?);", trimmed);
    await db.runAsync(
      "INSERT OR REPLACE INTO recent_searches (query, searched_at) VALUES (?, ?);",
      trimmed,
      now,
    );
    await db.runAsync(
      `DELETE FROM recent_searches
       WHERE query NOT IN (
         SELECT query FROM recent_searches ORDER BY searched_at DESC LIMIT ?
       );`,
      MAX_RECENT_SEARCHES,
    );
  }

  async removeRecentSearch(query: string): Promise<void> {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }

    const db = await this.getDb();
    if (!db) {
      const normalized = trimmed.toLowerCase();
      this.memoryFallback = this.memoryFallback.filter((item) => item.toLowerCase() !== normalized);
      return;
    }

    await db.runAsync("DELETE FROM recent_searches WHERE LOWER(query) = LOWER(?);", trimmed);
  }

  async clearRecentSearches(): Promise<void> {
    const db = await this.getDb();
    if (!db) {
      this.memoryFallback = [];
      return;
    }
    await db.execAsync("DELETE FROM recent_searches;");
  }
}
