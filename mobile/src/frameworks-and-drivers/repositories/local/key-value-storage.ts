import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

export interface KeyValueStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** expo-secure-store has no web implementation, so fall back to localStorage there. */
const webStorage: KeyValueStorage = {
  async getItemAsync(key) {
    return globalThis.localStorage?.getItem(key) ?? null;
  },
  async setItemAsync(key, value) {
    globalThis.localStorage?.setItem(key, value);
  },
  async deleteItemAsync(key) {
    globalThis.localStorage?.removeItem(key);
  },
};

export const keyValueStorage: KeyValueStorage = Platform.OS === "web" ? webStorage : SecureStore;
