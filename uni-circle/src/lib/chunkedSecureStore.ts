/**
 * Session storage for Supabase that survives SecureStore's size limit.
 *
 * Why: the phone's secure keychain (SecureStore) can reject values larger
 * than about 2 KB, and a Supabase session is often bigger than that.
 *
 * How: we split the value into chunks of 1,800 characters and store each
 * chunk under its own key ("<key>.0", "<key>.1", ...). A small manifest key
 * records how many chunks there are. Everything stays in the encrypted
 * keychain, so this needs no extra packages (Supabase's own "LargeSecureStore"
 * example needs three).
 */

export interface KeyValueStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export const CHUNK_SIZE = 1800;

// SecureStore keys may only contain letters, numbers, ".", "-" and "_".
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');
const manifestKey = (key: string) => `${safeKey(key)}.chunks`;
const chunkKey = (key: string, i: number) => `${safeKey(key)}.${i}`;

export function createChunkedStore(store: KeyValueStore) {
  async function removeItem(key: string): Promise<void> {
    const count = Number(await store.getItemAsync(manifestKey(key))) || 0;
    await Promise.all(
      Array.from({ length: count }, (_, i) => store.deleteItemAsync(chunkKey(key, i))),
    );
    await store.deleteItemAsync(manifestKey(key));
  }

  async function getItem(key: string): Promise<string | null> {
    const raw = await store.getItemAsync(manifestKey(key));
    if (raw === null) return null;
    const count = Number(raw);
    if (!Number.isInteger(count) || count < 0) return null;
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) => store.getItemAsync(chunkKey(key, i))),
    );
    // A missing chunk means a half-written session: treat it as signed out.
    if (parts.some((p) => p === null)) return null;
    return parts.join('');
  }

  async function setItem(key: string, value: string): Promise<void> {
    await removeItem(key); // clear any leftover chunks from a longer old value
    const count = Math.max(1, Math.ceil(value.length / CHUNK_SIZE));
    for (let i = 0; i < count; i++) {
      await store.setItemAsync(chunkKey(key, i), value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
    }
    // Written last, so a crash mid-write never leaves a manifest pointing at missing chunks.
    await store.setItemAsync(manifestKey(key), String(count));
  }

  return { getItem, setItem, removeItem };
}
