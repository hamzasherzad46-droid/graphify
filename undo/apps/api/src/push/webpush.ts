import { createCipheriv, createDecipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign, type KeyObject } from 'node:crypto';

/**
 * Web Push without an outside account: messages are encrypted for the browser (RFC 8291,
 * "aes128gcm" from RFC 8188) and signed with this server's VAPID key (RFC 8292). The browser's
 * push service (Google, Mozilla, Apple or Microsoft) only ever sees ciphertext.
 */

const b64url = (buf: Buffer) => buf.toString('base64url');
export const fromB64url = (s: string) => Buffer.from(s, 'base64url');

/** The order of the P-256 curve: a private key must be between 1 and n - 1. */
const P256_ORDER = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');

export interface VapidKeys {
  /** 32-byte private scalar. */
  privateKey: Buffer;
  /** 65-byte uncompressed public key, base64url: the browser's applicationServerKey. */
  publicKey: string;
  signingKey: KeyObject;
}

export function isValidPrivateScalar(d: Buffer): boolean {
  if (d.length !== 32) return false;
  const n = BigInt(`0x${d.toString('hex')}`);
  return n > 0n && n < P256_ORDER;
}

export function vapidKeysFrom(privateKey: Buffer): VapidKeys {
  if (!isValidPrivateScalar(privateKey)) throw new Error('A VAPID private key must be a 32-byte P-256 scalar.');
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(privateKey);
  const pub = ecdh.getPublicKey();
  const signingKey = createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: b64url(privateKey), x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)) },
    format: 'jwk',
  });
  return { privateKey, publicKey: b64url(pub), signingKey };
}

/** A key derived from APP_SECRET, so a deployment has a stable VAPID key without extra setup. */
export function deriveVapidPrivateKey(appSecret: string): Buffer {
  for (let i = 0; ; i++) {
    const d = Buffer.from(hkdfSync('sha256', appSecret, 'undo', `web push vapid v1 ${i}`, 32));
    if (isValidPrivateScalar(d)) return d;
  }
}

/**
 * The Authorization header for one push service: a JWT naming that service's origin, valid for
 * 12 hours, signed with ES256, plus the public key it can be checked with.
 */
export function vapidAuthorization(endpoint: string, subject: string, keys: VapidKeys, now = Date.now()): string {
  const header = b64url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(
    Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })),
  );
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), { key: keys.signingKey, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${header}.${claims}.${b64url(signature)}, k=${keys.publicKey}`;
}

/** One record is plenty: notifications are small, and push services accept about 4 KB. */
const RECORD_SIZE = 4096;
export const MAX_PLAINTEXT = 3000;

const info = (label: string) => Buffer.from(`Content-Encoding: ${label}\0`, 'latin1');

function deriveContentKeys(ecdhSecret: Buffer, authSecret: Buffer, uaPublic: Buffer, asPublic: Buffer, salt: Buffer) {
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'latin1'), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32));
  return {
    cek: Buffer.from(hkdfSync('sha256', ikm, salt, info('aes128gcm'), 16)),
    nonce: Buffer.from(hkdfSync('sha256', ikm, salt, info('nonce'), 12)),
  };
}

/**
 * Encrypts a message for one browser subscription (RFC 8291). `uaPublic` is the subscription's
 * p256dh key (65 bytes) and `authSecret` its auth secret (16 bytes). The sender key and salt are
 * fresh for every message; tests pass fixed ones to check against known output.
 */
export function encryptPayload(
  plaintext: Buffer,
  uaPublic: Buffer,
  authSecret: Buffer,
  fixed: { senderPrivateKey?: Buffer; salt?: Buffer } = {},
): Buffer {
  if (plaintext.length > MAX_PLAINTEXT) throw new Error('Push message too long.');
  const ecdh = createECDH('prime256v1');
  if (fixed.senderPrivateKey) ecdh.setPrivateKey(fixed.senderPrivateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const salt = fixed.salt ?? randomBytes(16);
  const { cek, nonce } = deriveContentKeys(ecdh.computeSecret(uaPublic), authSecret, uaPublic, asPublic, salt);
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  // A single, final record: the content followed by the 0x02 delimiter and no padding.
  const sealed = Buffer.concat([cipher.update(Buffer.concat([plaintext, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, sealed]);
}

/** The browser's side of encryptPayload, for tests and a local stand-in push service. */
export function decryptPayload(body: Buffer, uaPrivateKey: Buffer, authSecret: Buffer): Buffer {
  const salt = body.subarray(0, 16);
  const idLength = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + idLength);
  const sealed = body.subarray(21 + idLength);
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(uaPrivateKey);
  const { cek, nonce } = deriveContentKeys(ecdh.computeSecret(asPublic), authSecret, ecdh.getPublicKey(), asPublic, salt);
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  const padded = Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0) end--;
  if (end < 0 || padded[end] !== 2) throw new Error('Bad padding delimiter.');
  return padded.subarray(0, end);
}

/** True for a valid uncompressed P-256 point (a subscription's p256dh key). */
export function isValidP256PublicKey(key: Buffer): boolean {
  if (key.length !== 65 || key[0] !== 4) return false;
  try {
    const probe = createECDH('prime256v1');
    probe.generateKeys();
    probe.computeSecret(key);
    return true;
  } catch {
    return false;
  }
}
