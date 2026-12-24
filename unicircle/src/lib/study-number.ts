/**
 * "Study today": one number for the work, the way Money has one for spending.
 *
 * It takes everything that's due (coursework, exams), works out the hours each still needs, counts
 * the days left around classes, days off and the most you'd want to do in a day, and finds the
 * smallest steady amount that gets it all done in time. Do that much each day and it never goes up,
 * and nothing has to be crammed. Then it splits today into a few blocks: what, how long and when.
 *
 * Pure, with type-only imports outside classes.ts, so the tests can live a term with it.
 */
import type { AppState, Assignment, Exam, FocusSession, StudyPrefs } from '@/data/types';
import { classesOn, freeGaps, hhmm, minuteOf, plusDays, type Gap } from './classes.ts';

const DAY = 86_400_000;
const STEP = 5;
/** Nobody starts work for a shorter sitting than this. */
const SITTING = 25;
export const DEFAULT_MAX = 240;
/** Study happens between these times, unless it's a late night. */
const FROM = 9 * 60;
const TO = 21 * 60 + 30;
const LATEST = 23 * 60;
/** Work due further ahead than this doesn't count yet. */
const HORIZON = 120;
const OVERDUE = 14;

const up = (n: number) => Math.ceil(n / STEP - 1e-6) * STEP + 0;
const down = (n: number) => Math.max(0, Math.floor(n / STEP + 1e-6) * STEP);
const dayNo = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

type StudyState = Pick<AppState, 'assignments' | 'exams' | 'decks' | 'sessions'> & Partial<Pick<AppState, 'breaks' | 'focus' | 'studyPrefs' | 'modules'>>;

// ---------------------------------------------------------------------------------------------
// How long things take

/** Hours for a typical piece of UK coursework, when there's no word count to go on. */
const KIND_HOURS: Record<Assignment['kind'], number> = {
  Essay: 12,
  Report: 12,
  'Lab report': 6,
  'Problem set': 4,
  Presentation: 6,
  Project: 20,
  Dissertation: 90,
  Portfolio: 15,
};

/** Our estimate for a whole piece of coursework, in minutes. The student can change it. */
export function courseworkMinutes(a: Pick<Assignment, 'kind' | 'wordCount' | 'weight'>): number {
  const wordy = a.wordCount && a.kind !== 'Presentation' && a.kind !== 'Problem set';
  const hours = wordy ? 2 + (a.wordCount! / 1000) * (a.kind === 'Dissertation' ? 8 : 5) : (KIND_HOURS[a.kind] ?? 10);
  const w = a.weight || 0;
  const matters = w <= 0 ? 1 : w <= 10 ? 0.6 : w <= 20 ? 0.8 : w > 60 && a.kind !== 'Dissertation' ? 1.25 : 1;
  return Math.round((clamp(hours * matters, 1, 150) * 60) / 30) * 30;
}

/** Revision for one topic, by how sure of it you are (0 to 3), in minutes. */
const TOPIC_MIN = [180, 120, 75, 30];

export function examMinutes(e: Pick<Exam, 'topics'>): number {
  if (!e.topics.length) return 600;
  return clamp(
    e.topics.reduce((t, x) => t + (TOPIC_MIN[clamp(Math.round(x.confidence), 0, 3)] ?? 120), 0),
    60,
    2400,
  );
}

const share = (list: { done: boolean }[]) => (list.length ? list.filter((x) => x.done).length / list.length : 0);

// ---------------------------------------------------------------------------------------------
// What's still to do

export interface StudyItem {
  id: string;
  kind: 'coursework' | 'exam';
  /** "Essay", "Exam". */
  what: string;
  title: string;
  moduleId: string;
  due: Date;
  /** Days from today it's due (negative when overdue). */
  days: number;
  /** The last day to work on it, counted from today: the day before it's due, when there is one. */
  last: number;
  /** Minutes still to do now, and as they were this morning. */
  left: number;
  atDawn: number;
  /** Minutes done on it today. */
  today: number;
  /** Our estimate, rather than the student's own. */
  guess: boolean;
  /** The next thing to do on it. */
  next?: string;
  url: string;
}

/** Which piece of work each focus session counts towards: what it was started for, or the next thing due in its module. */
function credit(s: StudyState): Map<string, FocusSession[]> {
  const out = new Map<string, FocusSession[]>();
  const all = [...s.assignments.map((a) => ({ id: a.id, moduleId: a.moduleId, due: Date.parse(a.due) })), ...s.exams.map((e) => ({ id: e.id, moduleId: e.moduleId, due: Date.parse(e.date) }))].sort((a, b) => a.due - b.due);
  const ids = new Set(all.map((x) => x.id));
  for (const f of s.focus || []) {
    const at = Date.parse(f.startedAt);
    const id = f.taskId ? (ids.has(f.taskId) ? f.taskId : undefined) : f.moduleId ? all.find((x) => x.moduleId === f.moduleId && x.due > at && x.due - at < 42 * DAY)?.id : undefined;
    if (id) out.set(id, [...(out.get(id) || []), f]);
  }
  return out;
}

const minutes = (list: FocusSession[], since = 0) => list.reduce((t, f) => (Date.parse(f.endedAt) > since ? t + Math.max(0, f.minutes) : t), 0);

/** Minutes left on a piece of work. Whichever says more is done wins: steps ticked off, or time put in. */
function leftOf(total: number, own: Assignment['workLeft'], ticked: number, done: FocusSession[]): number {
  if (own) {
    const rest = own.done < 1 ? clamp((ticked - own.done) / (1 - own.done), 0, 1) : 0;
    return own.min - Math.max(own.min * rest, minutes(done, Date.parse(own.at)));
  }
  return total - Math.max(total * ticked, minutes(done));
}

/** Everything still to do that's due in the next few months, soonest first. */
export function studyItems(s: StudyState, now: Date): StudyItem[] {
  const today = dayNo(now);
  const dawn = plusDays(now, 0).getTime();
  const done = credit(s);
  const out: StudyItem[] = [];

  const add = (x: { id: string; kind: StudyItem['kind']; what: string; title: string; moduleId: string; due: string; total: number; own: Assignment['workLeft']; ticked: number; next?: string; url: string }) => {
    const due = new Date(x.due);
    if (Number.isNaN(due.getTime())) return;
    const days = dayNo(due) - today;
    // An exam is over once it starts. Late coursework still has to be done, for a while.
    if (days > HORIZON || (x.kind === 'exam' ? due <= now : days < -OVERDUE)) return;
    const fs = done.get(x.id) || [];
    const put = minutes(fs.filter((f) => Date.parse(f.endedAt) >= dawn));
    const rest = leftOf(x.total, x.own, x.ticked, fs);
    // It isn't finished until it's handed in: from the next day, there's still a last look to do.
    const check = x.kind === 'coursework' && rest <= 0;
    const left = check && !put ? 30 : rest;
    if (left <= 0 && !put) return;
    out.push({
      id: x.id,
      kind: x.kind,
      what: x.what,
      title: x.title,
      moduleId: x.moduleId,
      due,
      days,
      last: days > 0 ? days - 1 : days < 0 ? 1 : 0,
      left: Math.max(0, Math.round(left)),
      atDawn: Math.max(0, Math.round(left)) + put,
      today: put,
      guess: !x.own,
      next: check ? 'Check it over and hand it in' : x.next,
      url: x.url,
    });
  };

  for (const a of s.assignments) {
    if (a.submitted) continue;
    const next = a.milestones.find((m) => !m.done)?.title;
    add({ id: a.id, kind: 'coursework', what: a.kind, title: a.title, moduleId: a.moduleId, due: a.due, total: courseworkMinutes(a), own: a.workLeft, ticked: share(a.milestones), next: next ?? (a.milestones.length ? 'Check it over and hand it in' : undefined), url: `/assignment/${a.id}` });
  }
  for (const e of s.exams) {
    const task = e.plan.filter((t) => !t.done).sort((a, b) => a.date.localeCompare(b.date))[0];
    const topic = e.topics.find((t) => t.id === task?.topicId) ?? [...e.topics].sort((a, b) => a.confidence - b.confidence)[0];
    add({ id: e.id, kind: 'exam', what: 'Exam', title: e.title, moduleId: e.moduleId, due: e.date, total: examMinutes(e), own: e.workLeft, ticked: share(e.plan), next: topic ? `Revise ${topic.name}` : undefined, url: `/exam/${e.id}` });
  }
  return out.sort((a, b) => a.last - b.last || a.due.getTime() - b.due.getTime() || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------------------------------------
// Days and the steady amount

const maxOf = (p?: StudyPrefs) => clamp(p?.max || DEFAULT_MAX, 30, 720);
const isOff = (p: StudyPrefs | undefined, d: Date) => !!p?.off?.includes((d.getDay() + 6) % 7);

/** The most study a day can hold: what the student says, or half the free time on a day packed with classes. */
function capacity(s: StudyState, d: Date, daysOff: boolean, max = maxOf(s.studyPrefs)): number {
  if (daysOff && isOff(s.studyPrefs, d)) return 0;
  const free = freeGaps(s, d, FROM, TO, 1).reduce((t, g) => t + g.end - g.start, 0);
  return down(Math.min(max, free / 2));
}

const room = (caps: number[], last: number, level: number) => {
  let t = 0;
  for (let i = 0; i <= last && i < caps.length; i++) t += Math.min(caps[i], level);
  return t;
};

/** The smallest steady minutes a day that fit `work` in by day `last`, or null when it can't be done. */
function need(caps: number[], last: number, work: number): number | null {
  if (work <= 0) return 0;
  const most = Math.max(...caps.slice(0, last + 1), 0);
  if (room(caps, last, most) < work - 1) return null;
  let lo = 0;
  let hi = Math.ceil(most / STEP);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (room(caps, last, mid * STEP) >= work - 1) hi = mid;
    else lo = mid + 1;
  }
  return lo * STEP;
}

/** Less than a proper sitting: worth doing in full if something is due within four weeks, not at all if it's further off. */
const sitting = (level: number, soonest: number) => (level && level < SITTING ? (soonest < 28 ? SITTING : 0) : level);

interface Levels {
  /** The steady amount that covers each item and everything due before it. */
  each: number[];
  level: number;
  /** The item that sets it. */
  pinch: number;
  short?: { item: number; minutes: number };
}

function levels(items: { last: number; work: number }[], caps: number[]): Levels {
  const each: number[] = [];
  let sum = 0;
  let level = 0;
  let pinch = 0;
  let short: Levels['short'];
  items.forEach((x, i) => {
    sum += x.work;
    const last = Math.max(0, x.last);
    const n = need(caps, last, sum);
    if (n === null && !short) short = { item: i, minutes: Math.ceil(sum - room(caps, last, Infinity)) };
    const v = n ?? Math.max(...caps, 0);
    if (v > level) {
      level = v;
      pinch = i;
    }
    each.push(level);
  });
  return { each, level, pinch, short };
}

export interface StudyBlock {
  key: string;
  kind: 'work' | 'cards';
  minutes: number;
  title: string;
  sub: string;
  /** When there's room for it today ("13:10"). */
  from?: string;
  item?: StudyItem;
  url: string;
}

export interface StudyShort {
  /** What can't be finished in time, and how many minutes don't fit. */
  item: StudyItem;
  minutes: number;
  /** A longer day that would fit it in, if there's a sensible one. */
  max?: number;
}

export interface StudyPlan {
  /** Minutes still to do today. */
  left: number;
  /** Today's whole amount, and what's been done of it. */
  target: number;
  done: number;
  /** The steady amount a day everything needs. Today can be less, when there isn't room for it. */
  steady: number;
  /** What tomorrow becomes if nothing more is done today, and if today's is done. */
  tomorrow: number;
  tomorrowIfDone: number;
  /** Too late, or too busy, to do all of it today. */
  late: boolean;
  dayOff: boolean;
  /** Working on days off, because it wouldn't fit otherwise. */
  usesDaysOff: boolean;
  pinch?: StudyItem;
  short?: StudyShort;
  blocks: StudyBlock[];
  /** Flashcards due today, on top. */
  cards: number;
  items: StudyItem[];
  /** The next seven days, today first. */
  week: { date: Date; minutes: number; off: boolean }[];
}

const workOn = (items: StudyItem[], dawn: boolean, from = 0) => items.map((x) => ({ last: x.last - from, work: dawn ? x.atDawn : x.left }));

/** Free minutes from now until late. */
function freeLeft(s: StudyState, now: Date): Gap[] {
  const at = now.getHours() * 60 + now.getMinutes();
  return freeGaps(s, now, Math.max(at, 6 * 60), Math.max(LATEST, Math.min(at + 60, 1435)), 10);
}

/** Minutes to go through `n` flashcards. */
export const cardMinutes = (n: number) => (n ? clamp(up(n * 0.35), 5, 20) : 0);

/** The usual time of day (minutes since midnight) this student starts studying, once there's enough to go on. */
export function usualStart(focus: FocusSession[] | undefined, now: Date): number | null {
  const since = now.getTime() - 35 * DAY;
  const firsts = new Map<number, number>();
  for (const f of focus || []) {
    const at = new Date(f.startedAt);
    if (at.getTime() < since || at > now || f.minutes < 5) continue;
    const d = dayNo(at);
    const min = at.getHours() * 60 + at.getMinutes();
    firsts.set(d, Math.min(firsts.get(d) ?? 9999, min));
  }
  if (firsts.size < 4) return null;
  // The busiest two-hour stretch, if at least half their days start in it.
  const times = [...firsts.values()].sort((a, b) => a - b);
  let best: number[] = [];
  for (const t of times) {
    const run = times.filter((x) => x >= t && x < t + 120);
    if (run.length > best.length) best = run;
  }
  return best.length * 2 >= times.length ? Math.round(best[Math.floor((best.length - 1) / 2)] / 15) * 15 : null;
}

export function studyPlan(s: StudyState, now: Date): StudyPlan | null {
  const items = studyItems(s, now);
  const cardsDue = s.decks.reduce((t, d) => t + d.cards.filter((c) => new Date(c.due) <= now).length, 0);
  const open = items.filter((x) => x.atDawn > 0);
  if (!open.length && !cardsDue) return null;

  const horizon = Math.max(7, ...open.map((x) => x.last + 1));
  const capsWith = (daysOff: boolean, max?: number) => Array.from({ length: horizon + 1 }, (_, i) => capacity(s, plusDays(now, i), daysOff, max));
  const caps = capsWith(true);
  let l = levels(workOn(open, true), caps);
  // It doesn't fit with days off kept free: use them, soonest first, and only as many as it takes.
  const given = new Set<number>();
  for (let i = 0; l.short && i <= horizon; i++) {
    if (!isOff(s.studyPrefs, plusDays(now, i))) continue;
    caps[i] = capacity(s, plusDays(now, i), false);
    given.add(i);
    l = levels(workOn(open, true), caps);
  }
  const off = (i: number) => isOff(s.studyPrefs, plusDays(now, i)) && !given.has(i);

  const dawn = plusDays(now, 0).getTime();
  const done = minutes((s.focus || []).filter((f) => Date.parse(f.endedAt) >= dawn));
  const steady = sitting(l.level, open[0]?.last ?? 0);
  const total = open.reduce((t, x) => t + x.atDawn, 0);
  const target = Math.min(caps[0], steady, up(total));
  const gaps = freeLeft(s, now);
  const free = down(gaps.reduce((t, g) => t + g.end - g.start, 0));
  const wanted = Math.min(Math.max(0, up(target - done)), up(open.reduce((t, x) => t + x.left, 0)));
  const left = Math.min(wanted, free);

  // From tomorrow, with today's gone.
  const after = (worked: number) => {
    let rest = worked;
    const later = open.map((x) => {
      const w = Math.max(0, x.left - rest);
      rest = Math.max(0, rest - x.left);
      return { last: x.last - 1, work: w };
    });
    return sitting(levels(later, caps.slice(1)).level, later.find((x) => x.work > 0)?.last ?? 0);
  };

  const blocks = split(open, l.each, left);
  const cards = cardMinutes(cardsDue);
  if (cardsDue) {
    const deck = [...s.decks].sort((a, b) => dueIn(b, now) - dueIn(a, now))[0];
    blocks.unshift({ key: 'cards', kind: 'cards', minutes: cards, title: `${cardsDue} ${cardsDue === 1 ? 'flashcard' : 'flashcards'}`, sub: 'Quick to do, and it’s what makes things stick', url: `/deck/${deck.id}` });
  }
  place(blocks, gaps, usualStart(s.focus, now), now.getHours() * 60 + now.getMinutes());

  const short = l.short && { item: open[l.short.item], minutes: up(l.short.minutes), max: longerDay(open, capsWith, maxOf(s.studyPrefs)) };
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = plusDays(now, i);
    return { date, off: off(i), minutes: i === 0 ? target : 0 };
  });
  const ifDone = after(left);
  forecast(open, caps, left, week);

  return {
    left,
    target,
    done,
    steady,
    tomorrow: after(0),
    tomorrowIfDone: ifDone,
    late: wanted > left,
    dayOff: off(0),
    usesDaysOff: given.size > 0,
    pinch: open[l.pinch],
    short,
    blocks,
    cards,
    items: open,
    week,
  };
}

const dueIn = (d: { cards: { due: string }[] }, now: Date) => d.cards.filter((c) => new Date(c.due) <= now).length;

/** The shortest longer day (up to ten hours) that would fit everything in. */
function longerDay(items: StudyItem[], capsWith: (daysOff: boolean, max?: number) => number[], from: number): number | undefined {
  for (let max = Math.ceil((from + 1) / 60) * 60; max <= 600; max += 60) if (!levels(workOn(items, true), capsWith(false, max)).short) return max;
  return undefined;
}

/** What each of the next days comes to if every day's amount gets done. */
function forecast(items: StudyItem[], caps: number[], today: number, week: StudyPlan['week']) {
  const work = items.map((x) => x.left);
  const take = (n: number) => {
    for (let i = 0; i < work.length && n > 0; i++) {
      const t = Math.min(work[i], n);
      work[i] -= t;
      n -= t;
    }
  };
  take(today);
  for (let d = 1; d < week.length; d++) {
    const rest = items.map((x, i) => ({ last: x.last - d, work: work[i] }));
    const n = sitting(levels(rest, caps.slice(d)).level, rest.find((x) => x.work > 0)?.last ?? 0);
    week[d].minutes = Math.min(caps[d] ?? 0, up(work.reduce((a, b) => a + b, 0)), n);
    take(week[d].minutes);
  }
}

/**
 * Splits today's minutes between the pieces of work. Each gets what it needs to stay on course, soonest
 * first, so an exam next month still gets a little while an essay is due. Slivers go to what's due first.
 */
function split(items: StudyItem[], each: number[], left: number): StudyBlock[] {
  const out: { item: StudyItem; minutes: number }[] = [];
  let given = 0;
  let before = 0;
  items.forEach((item, i) => {
    // Its part of today, less what's been done on it today.
    const part = Math.max(0, each[i] - before);
    before = Math.max(before, each[i]);
    const n = Math.min(up(part) - item.today, left - given, up(item.left));
    if (n <= 0) return;
    out.push({ item, minutes: n });
    given += n;
  });
  // What's over goes to the work due soonest that still has room.
  for (const item of items) {
    if (given >= left) break;
    const b = out.find((x) => x.item === item);
    const n = Math.min(left - given, up(item.left) - (b?.minutes ?? 0));
    if (n <= 0) continue;
    if (b) b.minutes += n;
    else out.push({ item, minutes: n });
    given += n;
  }
  // A few minutes isn't worth sitting down for: add it to something due earlier that can take it.
  for (let i = out.length - 1; i > 0; i--) {
    if (out[i].minutes >= 20) continue;
    const home = out.slice(0, i).find((x) => x.minutes + out[i].minutes <= up(x.item.left));
    if (!home) continue;
    home.minutes += out[i].minutes;
    out.splice(i, 1);
  }
  return out
    .sort((a, b) => items.indexOf(a.item) - items.indexOf(b.item))
    .map(({ item, minutes }) => ({ key: item.id, kind: 'work' as const, minutes, title: item.next ?? (item.kind === 'exam' ? 'Revise' : 'Work on it'), sub: item.title, item, url: item.url }));
}

/** Gives each block a start time in today's free gaps, near the student's usual time if there's room for it all. */
function place(blocks: StudyBlock[], gaps: Gap[], usual: number | null, now: number) {
  const total = blocks.reduce((t, b) => t + b.minutes + 10, 0);
  let at = now;
  if (usual && usual > now) {
    const room = gaps.reduce((t, g) => t + Math.max(0, g.end - Math.max(g.start, usual)), 0);
    if (room >= total) at = usual;
  }
  let g = 0;
  for (const b of blocks) {
    while (g < gaps.length && gaps[g].end - Math.max(at, gaps[g].start) < Math.min(b.minutes, SITTING)) g++;
    if (g >= gaps.length) return;
    const start = Math.ceil(Math.max(at, gaps[g].start) / 5) * 5;
    b.from = hhmm(start);
    at = start + b.minutes + 10;
    // Runs past the gap: the rest carries on in the next one.
    while (g < gaps.length - 1 && at > gaps[g].end) {
      const over = at - gaps[g].end;
      g++;
      at = gaps[g].start + over;
    }
  }
}

/** The free gap a moment is in: from when, until when, and the class it ends at. */
export function gapNow(s: StudyState, now: Date): Gap | null {
  const at = now.getHours() * 60 + now.getMinutes();
  const on = classesOn(s, now).some((c) => minuteOf(c.start) <= at && at < minuteOf(c.end));
  if (on) return null;
  const g = freeGaps(s, now, at, TO, 1)[0];
  return g && g.start === at ? g : null;
}

/** "1h 20m", "45m". */
export const studyTime = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
};
