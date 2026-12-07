import { hmac, safeEqual } from '../lib/crypto';

const HOUR = 3600;

/**
 * Calendar files are fetched by the browser or phone without the app's sign-in, so each link is
 * signed for one person and one plan, and lasts between one and two hours (like media links).
 */
export function signCalendarUrl(publicApiUrl: string, secret: string, planId: string, userId: string, now = Date.now()): string {
  const exp = (Math.floor(now / 1000 / HOUR) + 2) * HOUR;
  return `${publicApiUrl}/v1/plans/${planId}/calendar.ics?user=${userId}&exp=${exp}&sig=${signature(secret, planId, userId, exp)}`;
}

function signature(secret: string, planId: string, userId: string, exp: number): string {
  return hmac(secret, `calendar:${planId}:${userId}:${exp}`).toString('base64url');
}

export function verifyCalendarSignature(
  secret: string,
  planId: string,
  userId: string,
  exp: string | undefined,
  sig: string | undefined,
  now = Date.now(),
): boolean {
  if (!exp || !sig || !/^\d{1,12}$/.test(exp)) return false;
  const expNum = Number(exp);
  if (expNum <= Math.floor(now / 1000)) return false;
  return safeEqual(Buffer.from(signature(secret, planId, userId, expNum)), Buffer.from(sig));
}

/** RFC 5545 text: backslash, semicolon, comma and new lines are escaped. */
function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Lines longer than 75 bytes are folded onto continuation lines that start with a space. */
function fold(line: string): string {
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    const limit = out.length ? 74 : 75; // continuation lines start with a space
    if (bytes + size > limit) {
      out.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n ');
}

/** 20261214T190000Z */
function utc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export interface CalendarEvent {
  uid: string;
  start: Date;
  end: Date;
  summary: string;
  location: string | null;
  description: string;
  stamp?: Date;
}

/** A one-event iCalendar file. Times are in UTC; calendar apps show them in local time. */
export function buildIcs(event: CalendarEvent): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//UNDO//Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `DTSTAMP:${utc(event.stamp ?? new Date())}`,
    `DTSTART:${utc(event.start)}`,
    `DTEND:${utc(event.end)}`,
    `SUMMARY:${escapeText(event.summary)}`,
    ...(event.location ? [`LOCATION:${escapeText(event.location)}`] : []),
    `DESCRIPTION:${escapeText(event.description)}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
