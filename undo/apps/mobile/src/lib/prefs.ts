import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Small on-device preferences (not secrets). Web uses localStorage; phones use the secure store. */
export const prefs = {
  async get(key: string): Promise<string | null> {
    const k = `undo.pref.${key}`;
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(k) ?? null;
    return SecureStore.getItemAsync(k);
  },
  async set(key: string, value: string): Promise<void> {
    const k = `undo.pref.${key}`;
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(k, value);
      return;
    }
    await SecureStore.setItemAsync(k, value);
  },
};
