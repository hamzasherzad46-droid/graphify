import { CHUNK_SIZE, createChunkedStore, type KeyValueStore } from '@/lib/chunkedSecureStore';

/** An in-memory stand-in for SecureStore that, like the real one, rejects big values. */
function fakeSecureStore(limit = 2048) {
  const data = new Map<string, string>();
  const store: KeyValueStore = {
    getItemAsync: async (k) => data.get(k) ?? null,
    setItemAsync: async (k, v) => {
      if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error(`invalid key ${k}`);
      if (v.length > limit) throw new Error('value too large');
      data.set(k, v);
    },
    deleteItemAsync: async (k) => {
      data.delete(k);
    },
  };
  return { store, data };
}

describe('chunked secure store', () => {
  it('round-trips a value much larger than SecureStore allows', async () => {
    const { store } = fakeSecureStore();
    const chunked = createChunkedStore(store);
    const session = JSON.stringify({ access_token: 'x'.repeat(9000), user: { id: 'abc' } });
    await chunked.setItem('sb-127-auth-token', session);
    expect(await chunked.getItem('sb-127-auth-token')).toBe(session);
  });

  it('cleans up extra chunks when a shorter value replaces a longer one', async () => {
    const { store, data } = fakeSecureStore();
    const chunked = createChunkedStore(store);
    await chunked.setItem('k', 'a'.repeat(CHUNK_SIZE * 4));
    await chunked.setItem('k', 'short');
    expect(await chunked.getItem('k')).toBe('short');
    expect([...data.keys()].sort()).toEqual(['k.0', 'k.chunks']);
  });

  it('removes everything on sign-out', async () => {
    const { store, data } = fakeSecureStore();
    const chunked = createChunkedStore(store);
    await chunked.setItem('k', 'b'.repeat(5000));
    await chunked.removeItem('k');
    expect(data.size).toBe(0);
    expect(await chunked.getItem('k')).toBeNull();
  });

  it('treats a half-written value as missing rather than returning garbage', async () => {
    const { store, data } = fakeSecureStore();
    const chunked = createChunkedStore(store);
    await chunked.setItem('k', 'c'.repeat(5000));
    data.delete('k.1');
    expect(await chunked.getItem('k')).toBeNull();
  });

  it('makes keys with unusual characters safe for SecureStore', async () => {
    const { store } = fakeSecureStore();
    const chunked = createChunkedStore(store);
    await chunked.setItem('sb:auth/token', 'v');
    expect(await chunked.getItem('sb:auth/token')).toBe('v');
  });

  it('stores an empty string', async () => {
    const { store } = fakeSecureStore();
    const chunked = createChunkedStore(store);
    await chunked.setItem('k', '');
    expect(await chunked.getItem('k')).toBe('');
  });
});
