import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/** Which key sealed a row, so the master key can be rotated later. */
export const KEY_ID = 'v1';

/** Each person's own key, derived from the master key and their id. */
function personKey(master: Buffer, userId: string): Buffer {
  return Buffer.from(hkdfSync('sha256', master, Buffer.from(userId), 'undo companion data key v1', 32));
}

/** AES-256-GCM: 12-byte nonce, 16-byte tag, then the ciphertext. Bound to the person's id. */
export function seal(master: Buffer, userId: string, text: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', personKey(master, userId), iv);
  cipher.setAAD(Buffer.from(userId));
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

/** Throws if the data was changed or belongs to someone else. */
export function unseal(master: Buffer, userId: string, sealed: Buffer): string {
  const decipher = createDecipheriv('aes-256-gcm', personKey(master, userId), sealed.subarray(0, 12));
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString('utf8');
}
