import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'undo.session';

/**
 * Native: the session token lives in the Keychain / Keystore via expo-secure-store.
 * Web: localStorage (expo-secure-store has no web implementation). A production web client
 * should move to an httpOnly cookie session; see docs/07-system-architecture.md.
 */
export const tokenStore = {
  async get(): Promise<string | null> {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    return SecureStore.getItemAsync(KEY);
  },
  async set(token: string): Promise<void> {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(KEY, token);
      return;
    }
    await SecureStore.setItemAsync(KEY, token);
  },
  async clear(): Promise<void> {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.removeItem(KEY);
      return;
    }
    await SecureStore.deleteItemAsync(KEY);
  },
};
