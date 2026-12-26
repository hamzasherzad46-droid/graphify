import { routineById } from '../content/routines';
import { addDays, dayKey, weekStart } from '../lib/dates';
import type { SessionLog } from '../state/types';

export interface Week {
  active: number;
  strength: number;
  balance: number;
  flexibility: number;
}

/** Counts days, not sessions, from Monday. There are no streaks to lose. */
export const weekSoFar = (sessions: SessionLog[], now: Date): Week => {
  const from = weekStart(now);
  const to = addDays(from, 7);
  const days = {
    active: new Set<string>(),
    strength: new Set<string>(),
    balance: new Set<string>(),
    flexibility: new Set<string>(),
  };
  for (const session of sessions) {
    const at = new Date(session.at);
    if (!session.finished || at < from || at >= to) continue;
    days.active.add(dayKey(at));
    for (const kind of routineById(session.routine)?.counts ?? []) days[kind].add(dayKey(at));
  }
  return {
    active: days.active.size,
    strength: days.strength.size,
    balance: days.balance.size,
    flexibility: days.flexibility.size,
  };
};

/** Monday to Sunday, and whether a session was finished that day. */
export const activeDays = (sessions: SessionLog[], now: Date): boolean[] => {
  const done = new Set(sessions.filter((session) => session.finished).map((session) => dayKey(session.at)));
  const from = weekStart(now);
  return [0, 1, 2, 3, 4, 5, 6].map((day) => done.has(dayKey(addDays(from, day))));
};
