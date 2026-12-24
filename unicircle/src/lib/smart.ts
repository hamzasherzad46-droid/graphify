/**
 * Smart reminders: at most one about studying and one about money a day, and only when there's a
 * reason. A study one comes in a real free gap (or at the time the student usually starts), says
 * exactly what to do, and doesn't come at all on a day off, after studying that day, or when nothing
 * needs doing. They thin out if they're not helping, and wait an hour for someone who already
 * studies most days, so they back a habit up rather than replace it.
 *
 * Pure, with type-only imports outside the other pure files, so the tests can run it directly.
 */
import type { AppState, ClassSession, Money } from '@/data/types';
import { breakOn, classesOn, freeGaps, hhmm, minuteOf, plusDays, ymd } from './classes.ts';
import { dayNo, lastCheck, occurrences, position } from './safe-spend.ts';
import { studyPlan, studyTime, usualStart, type StudyItem, type StudyPlan } from './study-number.ts';

export interface Nudge {
  id: string;
  at: number;
  title: string;
  body: string;
  url: string;
}

export type SmartState = Pick<AppState, 'assignments' | 'exams' | 'decks' | 'sessions' | 'modules'> & Partial<Pick<AppState, 'breaks' | 'focus' | 'studyPrefs' | 'lastStudyDay'>>;

const DAY = 86_400_000;
/** Never before or after these. */
const EARLIEST = 9 * 60;
const LATEST = 20 * 60 + 30;
const AHEAD = 21;
/** Days since they last studied (or opened the app, more or less) on which a reminder still comes. */
const THINNING = [0, 1, 2, 3, 5, 8, 13, 20];
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const wd = (d: Date) => (d.getDay() + 6) % 7;
const atMin = (d: Date, min: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(min / 60), min % 60).getTime();
const short = (t: string, n = 60) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const lower = (t: string) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

const urgent = (p: StudyPlan) => p.items.some((x) => x.days >= 0 && x.days <= 3 && x.left >= 60);

interface Moment {
  min: number;
  why: 'gap' | 'usual' | 'late' | 'day';
  before?: ClassSession;
}

/** The best moment to be reminded on a day, worked out from the timetable and habits alone, so it doesn't move about. */
function moment(s: SmartState, day: Date, usual: number | null, habit: boolean): Moment | null {
  const classes = classesOn(s, day);
  if (usual !== null) {
    let min = habit ? usual + 60 : usual;
    for (const c of classes) if (min >= minuteOf(c.start) - 10 && min < minuteOf(c.end) + 10) min = minuteOf(c.end) + 10;
    return min >= EARLIEST && min <= LATEST ? { min, why: habit ? 'late' : 'usual' } : null;
  }
  if (!classes.length) return { min: wd(day) >= 5 ? 11 * 60 : 10 * 60 + 30, why: 'day' };
  const gaps = freeGaps(s, day, EARLIEST, LATEST, 45);
  const between = gaps.filter((g) => g.after && g.before);
  const best = between.find((g) => g.end - g.start >= 60) ?? between[0];
  if (best) return { min: best.start, why: 'gap', before: best.before };
  // A late start leaves the morning free; otherwise once they've had time to get home.
  const last = gaps[gaps.length - 1];
  if (last?.after && last.start + 45 <= 19 * 60 + 30) return { min: last.start + 45, why: 'day' };
  if (gaps[0]?.before && gaps[0].end - 10 * 60 >= 90) return { min: 10 * 60, why: 'gap', before: gaps[0].before };
  return last ? { min: Math.min(LATEST, last.start + 15), why: 'day' } : null;
}

const dueWords = (x: StudyItem) => {
  const what = x.kind === 'exam' ? 'Exam' : x.what;
  if (x.days < 0) return `${what} overdue`;
  if (x.kind === 'exam') return x.days === 1 ? 'Exam tomorrow' : x.days <= 21 ? `Exam in ${x.days} days` : short(x.title, 50);
  return x.days === 0 ? `${what} due today` : x.days === 1 ? `${what} due tomorrow` : x.days < 7 ? `${what} due ${WEEKDAY[wd(x.due)]}` : `${what} due in ${x.days} days`;
};

/** Up to one study reminder a day for the next three weeks. */
export function studyNudges(s: SmartState, now: Date): Nudge[] {
  const out: Nudge[] = [];
  const focus = s.focus || [];
  const usual = usualStart(focus, now);
  const today = dayNo(now);
  const studied = new Set(focus.filter((f) => f.minutes >= 10).map((f) => dayNo(new Date(f.startedAt))));
  const habit = usual !== null && [1, 2, 3, 4, 5, 6, 7].filter((k) => studied.has(today - k)).length >= 4;
  const lastDay = Math.max(s.lastStudyDay ? dayNo(new Date(s.lastStudyDay)) : -Infinity, ...studied);

  for (let d = 0; d < AHEAD; d++) {
    const day = plusDays(now, d);
    if (d === 0 && studied.has(today)) continue;
    const p = studyPlan(s, new Date(atMin(day, 8 * 60)));
    if (!p || p.dayOff) continue;
    const block = p.blocks.find((b) => b.kind === 'work');
    const cards = p.blocks.find((b) => b.kind === 'cards');
    if (!block && !cards) continue;
    const rush = urgent(p);

    // Sunday evening: the week ahead, instead of a nudge, unless something can't wait.
    const coming = p.items.filter((x) => x.days >= 1 && x.days <= 7);
    const pressing = p.items.some((x) => x.days >= 0 && x.days <= 2 && x.left >= 60);
    if (wd(day) === 6 && coming.length && !pressing) {
      const names = coming.slice(0, 2).map((x) => `${short(x.title, 40)} ${WD[wd(x.due)]}`);
      push(day, 18 * 60, {
        title: `Your week: ${coming.length === 1 ? '1 deadline' : `${coming.length} deadlines`}`,
        body: `${names.join(', ')}${coming.length > 2 ? ` and ${coming.length - 2} more` : ''}.${p.steady ? ` About ${studyTime(p.steady)} a day covers it.` : ''}`,
        url: '/study-plan',
      });
      continue;
    }

    const idle = Math.min(today + d - lastDay, d + 3);
    if (!rush && !THINNING.includes(idle)) continue;
    const m = moment(s, day, usual, habit);
    if (!m) continue;
    if (!block) {
      const n = Number.parseInt(cards!.title, 10);
      if (n >= 5) push(day, m.min, { title: `${n} flashcards due`, body: `About ${cards!.minutes} minutes${m.why === 'gap' && m.before ? ` before ${m.before.title} at ${m.before.start}` : ''}. They stick best on time.`, url: '/study' });
      continue;
    }
    const x = block.item!;
    const mins = Math.min(50, block.minutes);
    const step = x.next ? lower(short(x.next)) : undefined;
    const doing = `${mins} minutes on ${short(x.title, 50)}`;
    const title = m.why === 'gap' && m.before ? `You’re free until ${hhmm(minuteOf(m.before.start) - 10)}` : m.why === 'usual' ? 'Your usual study time' : m.why === 'late' ? 'Still time to study today' : dueWords(x);
    const body = m.why === 'day' ? `${mins} minutes today keeps it easy${step ? `: ${step}` : ` on ${short(x.title, 50)}`}.` : `${doing}${step ? `: ${step}` : ''}.${x.days <= 7 ? ` ${dueWords(x)}.` : ''}`;
    push(day, m.min, { title, body, url: '/study-plan' });
  }
  return out;

  function push(day: Date, min: number, n: Pick<Nudge, 'title' | 'body' | 'url'>) {
    const at = atMin(day, Math.round(min / 5) * 5);
    if (at > now.getTime() + 60_000) out.push({ id: `s:${ymd(day)}`, at, ...n });
  }
}

/**
 * Up to one money reminder a day, and three in any week: money due in, a bill leaving tomorrow, or a
 * balance that's a week old. Never an amount. With `named` false (the web version, where our server
 * sends them) they don't say what the bill or payment is either.
 */
export function moneyNudges(m: Money, now: Date, named: boolean): Nudge[] {
  const pos = position(m, now);
  const check = lastCheck(m);
  if (!pos || !check) return [];
  const today = dayNo(now);
  const found: (Nudge & { day: number; rank: number })[] = [];
  const add = (offset: number, min: number, rank: number, title: string, body: string) => {
    const day = plusDays(now, offset);
    const at = atMin(day, min);
    if (at > now.getTime() + 60_000) found.push({ id: `m:${ymd(day)}`, at, title, body, url: '/money', day: offset, rank });
  };
  for (const f of m.flows || []) {
    for (const o of occurrences(f, today, today + 14)) {
      const d = o.day - today;
      const name = f.label.trim();
      if (f.kind === 'in') add(d, 9 * 60 + 30, 0, named && name ? `${name} due today` : 'Money due in today', 'Check it’s landed, then tap Yes to see your new number.');
      else if (f.amount >= 15 && d >= 1) add(d - 1, 18 * 60, 1, named && name ? `${name} leaves tomorrow` : 'A bill leaves tomorrow', 'It’s already taken off what’s safe to spend.');
    }
  }
  const old = dayNo(new Date(check.at)) + 7 - today;
  if (old >= 0) add(old, 12 * 60 + 30, 2, 'Is your balance still right?', 'Ten seconds with your bank app keeps your number honest.');

  const out: typeof found = [];
  for (const n of found.sort((a, b) => a.rank - b.rank || a.at - b.at)) {
    if (out.some((x) => x.day === n.day)) continue;
    if (out.filter((x) => Math.abs(x.day - n.day) < 7).length >= 3) continue;
    out.push(n);
  }
  return out.sort((a, b) => a.at - b.at).map(({ day: _d, rank: _r, ...n }) => n);
}

/** Drops smart reminders that would land on top of another one (a deadline, a class). */
export const spaced = (smart: Nudge[], others: { at: number }[], apart = 20 * 60_000) => smart.filter((n) => !others.some((o) => Math.abs(o.at - n.at) < apart));

// ---------------------------------------------------------------------------------------------
// Holidays

/** When UK terms usually break: Christmas, Easter and summer. A guess, only ever used to ask. */
export function likelyBreak(now: Date): { name: string; back: Date } | null {
  const y = now.getFullYear();
  const md = (now.getMonth() + 1) * 100 + now.getDate();
  if (md >= 1218 || md <= 106) return { name: 'Christmas', back: monday(new Date(md > 600 ? y + 1 : y, 0, 9)) };
  const easter = easterSunday(y);
  const from = (easter.getTime() - now.getTime()) / DAY;
  if (from <= 12 && from >= -8) return { name: 'Easter', back: monday(plusDays(easter, 13)) };
  if (md >= 615 && md <= 910) return { name: 'summer', back: monday(new Date(y, 8, 20)) };
  return null;
}

/** The first Monday on or after a day. */
const monday = (d: Date) => plusDays(d, (7 - wd(d)) % 7);

/** Easter Sunday (the anonymous Gregorian method). */
export function easterSunday(y: number): Date {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Whether to ask if weekly classes have stopped: a likely holiday, weekly classes, and no break saved for around now. */
export function askAboutBreak(s: Pick<AppState, 'sessions' | 'breaks'>, now: Date) {
  const likely = likelyBreak(now);
  if (!likely || !s.sessions.some((c) => c.day !== undefined)) return null;
  for (let i = -7; i <= 14; i++) if (breakOn(s, plusDays(now, i))) return null;
  return likely;
}
