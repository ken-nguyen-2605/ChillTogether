import * as SQLite from "expo-sqlite";
import type { SqliteAsyncDriver } from "./chat-message.store.sqlite";

export function openExpoChatDatabase(): Promise<SqliteAsyncDriver> {
  return SQLite.openDatabaseAsync("chilltogether.db");
}
