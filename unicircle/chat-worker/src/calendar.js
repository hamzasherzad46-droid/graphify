/**
 * Fetching a student's university timetable link (iCal) for the web app. A browser can't fetch
 * most universities' links itself (they don't allow it, CORS), so the server fetches it and hands
 * the calendar straight back. Nothing is kept: not the link, not the timetable. The phone apps
 * fetch the link themselves.
 *
 *   POST /api/calendar/fetch   { url }  →  { text }
 *
 * Only public https addresses, only a calendar comes back, at most 3 MB, 10 seconds, and a few
 * fetches an hour per student, so it can't be used to reach anything else.
 */
import { HttpError } from './util.js';

const MAX_BYTES = 3_000_000;
const TIMEOUT_MS = 10_000;
const REDIRECTS = 3;

/** A public https address: no IP addresses, no local names, no other ports, no passwords. */
export function calendarUrlOk(raw, testOrigins = []) {
  let url;
  try {
    url = new URL(String(raw).trim().replace(/^webcals?:\/\//i, 'https://'));
  } catch {
    return null;
  }
  if (testOrigins.includes(url.origin)) return url;
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || (url.port && url.port !== '443') || url.username || url.password) return null;
  if (String(raw).length > 2000 || !host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || host === 'localhost' || host.endsWith('.localhost')) return null;
  // IPv4, IPv6 and number-only hosts.
  if (/^[\d.]+$/.test(host) || host.startsWith('[') || /^0x/i.test(host)) return null;
  return url;
}

async function readCapped(res) {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel().catch(() => {});
      throw new HttpError(413, 'That calendar is too large.', 'too-large');
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.byteLength;
  }
  return new TextDecoder().decode(all);
}

export const calendarMethods = {
  async fetchCalendar(u, body) {
    if (!this.allow(`cal:${u.id}`, 30, 3_600_000, true)) throw new HttpError(429, 'Too many calendar syncs. Try again later.');
    const tests = String(this.env?.CALENDAR_TEST_ORIGINS || '').split(',').filter(Boolean);
    let url = calendarUrlOk(body?.url, tests);
    if (!url) throw new HttpError(400, 'That doesn’t look like a calendar link. It should start with https:// or webcal://.', 'bad-link');
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    let res;
    for (let hop = 0; ; hop++) {
      try {
        res = await fetch(url.toString(), { redirect: 'manual', signal, headers: { Accept: 'text/calendar, text/plain;q=0.8, */*;q=0.1', 'User-Agent': 'UniCircle calendar sync' } });
      } catch {
        throw new HttpError(502, 'Couldn’t reach that calendar. Check the link and try again.', 'unreachable');
      }
      if (res.status < 300 || res.status >= 400) break;
      const next = res.headers.get('Location');
      const nextUrl = next && hop < REDIRECTS ? calendarUrlOk(new URL(next, url).toString(), tests) : null;
      if (!nextUrl) throw new HttpError(502, 'Couldn’t reach that calendar. Check the link and try again.', 'unreachable');
      url = nextUrl;
    }
    if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410)
      throw new HttpError(502, 'Your university says that link no longer works. Copy a fresh link from your timetable page.', 'gone');
    if (!res.ok) throw new HttpError(502, 'Your university’s calendar didn’t answer. Try again later.', 'unreachable');
    const text = (await readCapped(res)).replace(/^\uFEFF/, '');
    if (!/^\s*BEGIN:VCALENDAR/i.test(text)) throw new HttpError(422, 'That link isn’t a calendar. Use the iCal or ICS link from your timetable page.', 'not-calendar');
    return { text };
  },
};
