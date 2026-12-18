/** Small helpers shared by the Hub and its parts. */
import { createHash, randomBytes } from 'node:crypto';

export class HttpError extends Error {
  /** `code` is a short machine word the app can act on (limit, verify, plus, off, busy, failed…). */
  constructor(status, message, code) {
    super(message);
    this.status = status;
    if (code) this.code = code;
  }
}

/** Trim, drop control characters (new lines and tabs stay), cap the length without splitting an emoji. */
export function clean(v, max) {
  if (typeof v !== 'string') return '';
  const s = v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return (/[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut).trimEnd();
}

export const hash = (t) => createHash('sha256').update(t).digest('hex');
export const newId = (p) => `${p}_${randomBytes(9).toString('base64url')}`;
export const now = () => new Date().toISOString();

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};
