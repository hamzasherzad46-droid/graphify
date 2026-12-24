/**
 * Which classes are on a day, the breaks when weekly ones stop, and the free time around them.
 * Pure, with type-only imports, so the tests can run it directly.
 */
import type { AppState, ClassSession, TermBreak } from '@/data/types';

type Timetable = Pick<AppState, 'sessions' | 'breaks'>;

const two = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const hhmm = (min: number) => `${two(Math.floor(min / 60))}:${two(Math.round(min) % 60)}`;
export const minuteOf = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
/** Midnight, `n` days from `d`. Counts in calendar days, so the clocks changing doesn't matter. */
export const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The break a day falls in, if any. */
export const breakOn = (s: Pick<AppState, 'breaks'>, date: Date): TermBreak | undefined => {
  const d = ymd(date);
  return (s.breaks || []).find((b) => b.from <= d && d <= b.to);
};

/** Classes on a day, in time order. Weekly ones stop during a break; ones with a date never do. */
export function classesOn(s: Timetable, date: Date): ClassSession[] {
  const wd = (date.getDay() + 6) % 7;
  const d = ymd(date);
  const off = !!breakOn(s, date);
  return s.sessions
    .filter((x) => (x.day !== undefined ? !off && x.day === wd : x.date ? ymd(new Date(x.date)) === d : false))
    .sort((a, b) => a.start.localeCompare(b.start));
}

export interface Gap {
  /** Minutes since midnight. */
  start: number;
  end: number;
  /** The class it comes after, and the one it ends at. */
  after?: ClassSession;
  before?: ClassSession;
}

/** Time to walk out of one class or into the next: not free. */
const WALK = 10;

/** Free stretches of at least `least` minutes on a day, between `from` and `to`. */
export function freeGaps(s: Timetable, date: Date, from: number, to: number, least = 25): Gap[] {
  const out: Gap[] = [];
  let at = from;
  let after: ClassSession | undefined;
  for (const c of classesOn(s, date)) {
    const start = minuteOf(c.start) - WALK;
    const end = Math.max(minuteOf(c.end), minuteOf(c.start)) + WALK;
    if (Math.min(start, to) - at >= least) out.push({ start: at, end: Math.min(start, to), after, before: start < to ? c : undefined });
    if (end > at) {
      at = Math.max(at, end);
      after = c;
    }
  }
  if (to - at >= least) out.push({ start: at, end: to, after });
  return out;
}
