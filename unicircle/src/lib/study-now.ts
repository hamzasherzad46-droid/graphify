/** The study number in the app: worked out once a minute for every screen, and starting a block of it. */
import { router } from 'expo-router';
import type { AppState } from '@/data/types';
import { getState } from '@/store';
import { startFocus, LENGTHS } from '@/lib/focus';
import { studyPlan, type StudyBlock, type StudyPlan } from '@/lib/study-number';
import { DAY_NAMES, daysUntil, fmtDate, weekday } from '@/lib/date';

let last: { key: unknown[]; plan: StudyPlan | null } | null = null;

/** Today's plan. Kept until something it depends on changes, as several parts of a screen ask for it. */
export function planNow(s: AppState, now: Date): StudyPlan | null {
  const key = [s.assignments, s.exams, s.decks, s.sessions, s.breaks, s.focus, s.studyPrefs, Math.floor(now.getTime() / 60_000)];
  if (last && last.key.every((x, i) => x === key[i])) return last.plan;
  last = { key, plan: studyPlan(s, now) };
  return last.plan;
}

/** Everything still to do today, flashcards included. */
export const minutesToday = (p: StudyPlan) => p.left + p.cards;

/** Starts the focus timer for a block (or opens the flashcards). The time counts towards that piece of work. */
export function startBlock(b: StudyBlock) {
  if (b.kind === 'cards') return router.push(b.url as never);
  if (getState().timer) return router.push('/focus' as never);
  const len = b.minutes >= 50 ? LENGTHS[1] : b.minutes >= 25 ? LENGTHS[0] : LENGTHS[2];
  startFocus({ focusMin: len.focus, breakMin: len.short, longBreakMin: len.long, moduleId: b.item?.moduleId || undefined, taskId: b.item?.id });
  router.push('/focus' as never);
}

/** "by Thursday", "by Thu 14 Jan", "today", "tomorrow". */
export function byDay(d: Date, now: Date): string {
  const n = daysUntil(d.toISOString(), now);
  return n < 0 ? 'already late' : n === 0 ? 'by today' : n === 1 ? 'by tomorrow' : n < 7 ? `by ${DAY_NAMES[weekday(d)]}` : `by ${fmtDate(d)}`;
}
