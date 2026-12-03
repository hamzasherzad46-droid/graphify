import { hmac, safeEqual } from '../lib/crypto';

const HOUR = 3600;

/**
 * Media is served only through short-lived signed URLs. Expiry is rounded up to an hour
 * boundary so the same photo keeps the same URL for a while and can be cached by the app.
 * Valid for between one and two hours.
 */
export function signMediaUrl(publicApiUrl: string, secret: string, key: string, now = Date.now()): string {
  const exp = (Math.floor(now / 1000 / HOUR) + 2) * HOUR;
  const sig = signature(secret, key, exp);
  return `${publicApiUrl}/v1/media/${key}?exp=${exp}&sig=${sig}`;
}

function signature(secret: string, key: string, exp: number): string {
  return hmac(secret, `media:${key}:${exp}`).toString('base64url');
}

export function verifyMediaSignature(
  secret: string,
  key: string,
  exp: string | undefined,
  sig: string | undefined,
  now = Date.now(),
): { ok: true; secondsLeft: number } | { ok: false } {
  if (!exp || !sig || !/^\d{1,12}$/.test(exp)) return { ok: false };
  const expNum = Number(exp);
  const secondsLeft = expNum - Math.floor(now / 1000);
  if (secondsLeft <= 0) return { ok: false };
  const expected = Buffer.from(signature(secret, key, expNum));
  if (!safeEqual(expected, Buffer.from(sig))) return { ok: false };
  return { ok: true, secondsLeft };
}
