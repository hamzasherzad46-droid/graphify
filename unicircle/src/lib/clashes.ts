/**
 * Timetable clashes: two classes on the same day whose times overlap. Weekly classes are checked
 * against each other and against one-off sessions in the week shown.
 */
import type { AppState, ClassSession } from '@/data/types';
import { sessionsOn } from '@/store';
import { addDays, minutesOf, weekday } from '@/lib/date';

export interface Clash {
  date: Date;
  a: ClassSession;
  b: ClassSession;
}

const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  minutesOf(a.start) < minutesOf(b.end) && minutesOf(b.start) < minutesOf(a.end);

/** Every overlapping pair in the week starting on `monday`. */
export function weekClashes(s: AppState, monday: Date): Clash[] {
  const out: Clash[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    const list = sessionsOn(s, date);
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) if (overlaps(list[x], list[y])) out.push({ date, a: list[x], b: list[y] });
  }
  return out;
}

/** Classes a new weekly class on `day` (0 = Monday) from `start` to `end` would overlap, this coming week. */
export function clashesFor(s: AppState, day: number, start: string, end: string, now = new Date()): ClassSession[] {
  const ahead = (day - weekday(now) + 7) % 7;
  return sessionsOn(s, addDays(now, ahead)).filter((c) => overlaps(c, { start, end }));
}
