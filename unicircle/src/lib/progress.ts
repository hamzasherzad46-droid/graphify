/**
 * The Progress screen's numbers, worked out from what the app already keeps: focus rounds, quiz
 * attempts, marked mock exams, flashcard boxes and the study streak. Pure functions: the screen
 * passes in the state, the time, and the made-up example semester's ids to leave out.
 */
import type { AppState } from '@/data/types';
import { addDays, isSameDay, startOfDay } from '@/lib/date';

const DAY = 86_400_000;

export interface DayMinutes {
  date: Date;
  minutes: number;
}

/** Focus minutes for each of the last `days` days, oldest first, ending today. */
export function focusByDay(s: AppState, now: Date, days = 14): DayMinutes[] {
  const today = startOfDay(now);
  const out = Array.from({ length: days }, (_, i) => ({ date: addDays(today, i - days + 1), minutes: 0 }));
  for (const f of s.focus || []) {
    const d = new Date(f.startedAt);
    const slot = out.find((x) => isSameDay(x.date, d));
    if (slot) slot.minutes += Math.max(0, Math.round(f.minutes));
  }
  return out;
}

/** Focus minutes in the last 7 days, and the 7 days before that. */
export function focusWeeks(s: AppState, now: Date): { cur: number; prev: number } {
  const today = startOfDay(now).getTime();
  const from = today - 6 * DAY;
  let cur = 0;
  let prev = 0;
  for (const f of s.focus || []) {
    const t = startOfDay(new Date(f.startedAt)).getTime();
    if (t >= from && t <= today) cur += f.minutes;
    else if (t >= from - 7 * DAY && t < from) prev += f.minutes;
  }
  return { cur: Math.round(cur), prev: Math.round(prev) };
}

export interface Result {
  key: string;
  kind: 'quiz' | 'mock';
  title: string;
  date: string;
  score: number;
  total: number;
  pct: number;
  url: string;
}

/** Every quiz attempt and marked mock exam, newest first. */
export function results(s: AppState, skip: Set<string> = new Set()): Result[] {
  const out: Result[] = [];
  for (const q of s.quizzes) {
    if (skip.has(q.id)) continue;
    q.attempts.forEach((a, i) => {
      if (!(a.total > 0)) return;
      out.push({ key: `q:${q.id}:${i}`, kind: 'quiz', title: q.title, date: a.date, score: a.score, total: a.total, pct: Math.round((a.score / a.total) * 100), url: `/quiz/${q.id}` });
    });
  }
  for (const m of s.mocks || []) {
    if (skip.has(m.id) || !m.submittedAt || m.score == null || !(m.total! > 0)) continue;
    out.push({ key: `m:${m.id}`, kind: 'mock', title: m.title, date: m.submittedAt, score: m.score, total: m.total!, pct: Math.round((m.score / m.total!) * 100), url: `/mock/${m.id}` });
  }
  return out.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

/** Average percentage of the results from `fromDaysAgo` up to `toDaysAgo` (null if there are none). */
export function averageScore(list: Result[], now: Date, fromDaysAgo: number, toDaysAgo = 0): number | null {
  const hi = now.getTime() - toDaysAgo * DAY;
  const lo = now.getTime() - fromDaysAgo * DAY;
  const inside = list.filter((r) => {
    const t = Date.parse(r.date);
    return t > lo && t <= hi;
  });
  return inside.length ? Math.round(inside.reduce((a, r) => a + r.pct, 0) / inside.length) : null;
}

export interface CardLevels {
  learning: number;
  getting: number;
  known: number;
  total: number;
}

/** Flashcards by how well they're known: boxes 0–1 still learning, 2–3 getting there, 4 known well. */
export function cardLevels(s: AppState, skip: Set<string> = new Set()): CardLevels {
  const c: CardLevels = { learning: 0, getting: 0, known: 0, total: 0 };
  for (const d of s.decks) {
    if (skip.has(d.id)) continue;
    for (const card of d.cards) {
      c.total++;
      if (card.box >= 4) c.known++;
      else if (card.box >= 2) c.getting++;
      else c.learning++;
    }
  }
  return c;
}

/** The study streak as it stands today: it's broken if the last study day was before yesterday. */
export function streakNow(s: AppState, now: Date): { days: number; todayDone: boolean } {
  if (!s.lastStudyDay || !s.studyStreak) return { days: 0, todayDone: false };
  const last = new Date(s.lastStudyDay);
  if (isSameDay(last, now)) return { days: s.studyStreak, todayDone: true };
  if (isSameDay(last, addDays(now, -1))) return { days: s.studyStreak, todayDone: false };
  return { days: 0, todayDone: false };
}

/** "3h 20m", "45m", "0m". */
export function hm(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  return h ? `${h}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`;
}

/** A clean top for the focus chart's axis, and its step: 30, 60, 90, 120, 180, 240, … minutes. */
export function niceTop(max: number): { top: number; step: number } {
  for (const step of [15, 30, 60, 120, 240]) {
    const top = Math.max(step, Math.ceil(max / step) * step);
    if (top / step <= 4) return { top, step };
  }
  return { top: Math.ceil(max / 240) * 240, step: Math.ceil(max / 240) * 60 };
}
