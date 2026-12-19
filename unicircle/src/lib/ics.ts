/**
 * Minimal iCalendar (.ics) parser for university timetable feeds.
 * Most UK universities publish a personal timetable as an iCal URL (e.g. via Scientia, CMIS or
 * Syllabus Plus). Weekly-recurring events become repeating sessions; everything else is one-off.
 */
import type { ClassSession, Module, SessionKind } from '@/data/types';
import { uid } from './id';
import { weekday } from './date';

interface RawEvent {
  [key: string]: string;
}

function unfold(text: string): string[] {
  return text
    .replace(/\r\n[ \t]/g, '')
    .replace(/\n[ \t]/g, '')
    .split(/\r?\n/);
}

function parseDate(v: string): Date | null {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  const [, y, mo, d, h = '0', mi = '0', s = '0', z] = m;
  return z ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)) : new Date(+y, +mo - 1, +d, +h, +mi, +s);
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function kindOf(summary: string): SessionKind {
  const s = summary.toLowerCase();
  if (s.includes('seminar')) return 'Seminar';
  if (s.includes('lab') || s.includes('practical')) return 'Lab';
  if (s.includes('tutorial')) return 'Tutorial';
  if (s.includes('workshop')) return 'Workshop';
  if (s.includes('lecture')) return 'Lecture';
  return 'Other';
}

/** The same class in two versions of a feed: name, day (or date) and start time. */
export const calendarKey = (x: Pick<ClassSession, 'title' | 'day' | 'date' | 'start'>) =>
  x.day != null ? `w|${x.title.trim().toLowerCase()}|${x.day}|${x.start}` : `d|${x.title.trim().toLowerCase()}|${(x.date || '').slice(0, 10)}|${x.start}`;

/** A weekly class whose last week has passed (UNTIL or COUNT in its rule). */
function weeklyOver(rule: string, start: Date, now: number): boolean {
  const until = rule.match(/UNTIL=([0-9TZ]+)/)?.[1];
  if (until) {
    const d = parseDate(until);
    if (d && d.getTime() < now) return true;
  }
  const count = Number(rule.match(/COUNT=(\d+)/)?.[1]);
  return count > 0 && start.getTime() + (count - 1) * 7 * 86_400_000 + 86_400_000 < now;
}

export function parseIcs(text: string, modules: Module[], now = Date.now()): { sessions: ClassSession[]; unknownCodes: string[] } {
  const lines = unfold(text);
  const events: RawEvent[] = [];
  let cur: RawEvent | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') cur = {};
    else if (line === 'END:VEVENT') {
      if (cur) events.push(cur);
      cur = null;
    } else if (cur) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const key = line.slice(0, idx).split(';')[0].toUpperCase();
      cur[key] = line
        .slice(idx + 1)
        .replace(/\\n/g, ' ')
        .replace(/\\,/g, ',')
        .replace(/\\;/g, ';');
    }
  }
  const unknown = new Set<string>();
  const seenWeekly = new Set<string>();
  const sessions: ClassSession[] = [];
  for (const e of events) {
    const start = parseDate(e.DTSTART || '');
    const end = parseDate(e.DTEND || '') || (start ? new Date(start.getTime() + 3600000) : null);
    if (!start || !end) continue;
    const summary = e.SUMMARY || 'Class';
    const code = summary.match(/\b[A-Z]{2,5}\s?\d{3,5}[A-Z]?\b/)?.[0]?.replace(/\s/, '');
    const mod = modules.find((m) => code && m.code.replace(/\s/, '') === code) || modules.find((m) => summary.toLowerCase().includes(m.name.toLowerCase()));
    if (!mod && code) unknown.add(code);
    const weekly = /FREQ=WEEKLY/.test(e.RRULE || '');
    if (weekly && weeklyOver(e.RRULE, start, now)) continue;
    const base = {
      id: uid('ses'),
      moduleId: mod?.id || 'mod_other',
      title: summary.replace(code || '', '').replace(/^[\s\-–:]+/, '') || summary,
      kind: kindOf(summary),
      start: hhmm(start),
      end: hhmm(end),
      room: e.LOCATION || 'TBC',
      source: 'calendar' as const,
    };
    if (weekly) {
      const key = `${base.title}|${weekday(start)}|${base.start}`;
      if (seenWeekly.has(key)) continue;
      seenWeekly.add(key);
      sessions.push({ ...base, day: weekday(start) });
    } else {
      sessions.push({ ...base, date: start.toISOString() });
    }
  }
  return { sessions, unknownCodes: [...unknown] };
}
