import { createECDH, createPublicKey, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptPayload,
  deriveVapidPrivateKey,
  encryptPayload,
  fromB64url,
  isValidP256PublicKey,
  isValidPrivateScalar,
  vapidAuthorization,
  vapidKeysFrom,
} from '../src/push/webpush';

// The worked example in RFC 8291, Appendix A.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_' +
    'yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

describe('web push encryption (RFC 8291)', () => {
  it('produces the RFC’s example message byte for byte', () => {
    const ua = createECDH('prime256v1');
    ua.setPrivateKey(fromB64url(RFC.uaPrivate));
    expect(ua.getPublicKey().toString('base64url')).toBe(RFC.uaPublic);
    const as = createECDH('prime256v1');
    as.setPrivateKey(fromB64url(RFC.asPrivate));
    expect(as.getPublicKey().toString('base64url')).toBe(RFC.asPublic);

    const body = encryptPayload(Buffer.from(RFC.plaintext), fromB64url(RFC.uaPublic), fromB64url(RFC.authSecret), {
      senderPrivateKey: fromB64url(RFC.asPrivate),
      salt: fromB64url(RFC.salt),
    });
    expect(body.toString('base64url')).toBe(RFC.body);
    expect(decryptPayload(fromB64url(RFC.body), fromB64url(RFC.uaPrivate), fromB64url(RFC.authSecret)).toString()).toBe(RFC.plaintext);
  });

  it('uses a fresh key and salt for every message, and only the right browser can read it', () => {
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const auth = Buffer.alloc(16, 7);
    const msg = Buffer.from(JSON.stringify({ title: 'UNDO', body: 'You have a new message' }));
    const a = encryptPayload(msg, ua.getPublicKey(), auth);
    const b = encryptPayload(msg, ua.getPublicKey(), auth);
    expect(a.subarray(0, 16).equals(b.subarray(0, 16))).toBe(false);
    expect(a.subarray(21, 86).equals(b.subarray(21, 86))).toBe(false);
    expect(a.readUInt32BE(16)).toBe(4096);
    expect(a.length).toBe(86 + msg.length + 1 + 16);
    expect(decryptPayload(a, ua.getPrivateKey(), auth).equals(msg)).toBe(true);
    expect(() => decryptPayload(a, ua.getPrivateKey(), Buffer.alloc(16, 8))).toThrow();
    const other = createECDH('prime256v1');
    other.generateKeys();
    expect(() => decryptPayload(a, other.getPrivateKey(), auth)).toThrow();
    expect(() => encryptPayload(Buffer.alloc(3001), ua.getPublicKey(), auth)).toThrow();
  });

  it('checks subscription keys are real P-256 points', () => {
    expect(isValidP256PublicKey(fromB64url(RFC.uaPublic))).toBe(true);
    expect(isValidP256PublicKey(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]))).toBe(false);
    expect(isValidP256PublicKey(fromB64url(RFC.uaPublic).subarray(0, 33))).toBe(false);
    expect(isValidP256PublicKey(Buffer.alloc(65))).toBe(false);
  });
});

describe('VAPID (RFC 8292)', () => {
  it('derives a stable key from the app secret and signs a short-lived token for the push service', () => {
    const d = deriveVapidPrivateKey('a'.repeat(40));
    expect(isValidPrivateScalar(d)).toBe(true);
    expect(deriveVapidPrivateKey('a'.repeat(40)).equals(d)).toBe(true);
    expect(deriveVapidPrivateKey('b'.repeat(40)).equals(d)).toBe(false);
    const keys = vapidKeysFrom(d);
    expect(fromB64url(keys.publicKey)).toHaveLength(65);

    const now = Date.UTC(2026, 11, 7, 12);
    const header = vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc:def', 'mailto:ops@example.com', keys, now);
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header)!;
    expect(m).not.toBeNull();
    expect(m[4]).toBe(keys.publicKey);
    expect(JSON.parse(fromB64url(m[1]!).toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(fromB64url(m[2]!).toString())).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: now / 1000 + 12 * 3600,
      sub: 'mailto:ops@example.com',
    });
    const pub = fromB64url(keys.publicKey);
    const key = createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') },
      format: 'jwk',
    });
    const signature = fromB64url(m[3]!);
    expect(signature).toHaveLength(64);
    expect(verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key, dsaEncoding: 'ieee-p1363' }, signature)).toBe(true);
    expect(verify('sha256', Buffer.from(`${m[1]}.${m[2]}x`), { key, dsaEncoding: 'ieee-p1363' }, signature)).toBe(false);
  });

  it('refuses keys outside the curve order', () => {
    expect(isValidPrivateScalar(Buffer.alloc(32))).toBe(false);
    expect(isValidPrivateScalar(Buffer.alloc(32, 0xff))).toBe(false);
    expect(isValidPrivateScalar(Buffer.alloc(31, 1))).toBe(false);
    expect(() => vapidKeysFrom(Buffer.alloc(32))).toThrow();
  });
});
