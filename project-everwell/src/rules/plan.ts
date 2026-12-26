import { type Feature, isOn } from '../config';
import { type Device, GUIDES, type Guide } from '../content/guides';
import { ROUTINES, type Routine } from '../content/routines';
import { checkFor } from '../content/safety';
import { canShow, shown } from '../content/signoff';
import { dayKey, daysBetween } from '../lib/dates';
import type { GameId, Plan, PlanItem, State } from '../state/types';
import { buildSession, LIMITS, minutesFor, worseStreak } from './movement';
import { canQuiz } from './quiz';
import { weekSoFar } from './week';

export const GAMES: readonly { id: GameId; name: string; minutes: number; feature?: Feature }[] = [
  { id: 'pairs', name: 'Matching pairs', minutes: 5 },
  { id: 'recall', name: 'Word recall', minutes: 5, feature: 'moreGames' },
  { id: 'next', name: 'What comes next', minutes: 5, feature: 'moreGames' },
  { id: 'faces', name: 'Names and faces', minutes: 5, feature: 'namesFaces' },
];

export const PEOPLE_FOR_QUIZ = 2;

export const gamesOn = () => GAMES.filter((game) => !game.feature || isOn(game.feature));

export const routinesOn = (preview?: boolean): Routine[] =>
  shown(ROUTINES, preview).filter(
    (routine) =>
      (!routine.feature || isOn(routine.feature)) &&
      // The questions that come first have to be approved as well.
      (!routine.area || canShow(checkFor(routine.area), preview)),
  );

/** A guide also needs a date and software version it was checked against. */
export const guidesOn = (preview: boolean): Guide[] =>
  preview ? [...GUIDES] : shown(GUIDES, false).filter((guide) => guide.checked !== null);

/** Higher is a better fit for today. All of it is arithmetic anyone can check. */
export const scoreRoutine = (routine: Routine, state: State, now: Date): number => {
  const { sessions, health } = state;
  const past = sessions.filter((s) => s.routine === routine.id && s.finished);
  const last = past[past.length - 1];
  const week = weekSoFar(sessions, now);
  let score = 0;

  if (routine.area && health.aches.includes(routine.area)) score += 3;
  if (routine.area && !health.aches.includes(routine.area)) score -= 4;

  // Strength, balance and flexibility on at least two days each week.
  if (routine.counts.includes('balance') && week.balance < 2) score += 2;
  if (routine.counts.includes('flexibility') && week.flexibility < 2) score += 1;
  if (routine.counts.includes('strength') && week.strength < 2) score += 1;

  // Bring back what felt good, and leave some space between repeats.
  if (last?.feel === 'better') score += 2;
  if (last) {
    const gap = daysBetween(last.at, now);
    if (gap <= 1) score -= 4;
    else if (gap === 2) score -= 1;
  }
  return score;
};

/** Left out of the plan after it has felt worse twice running, until the rest period is over. */
export const isPaused = (routine: Routine, state: State, now: Date): boolean => {
  if (worseStreak(routine.id, state.sessions) < LIMITS.worseInARow) return false;
  const last = state.sessions.filter((s) => s.routine === routine.id && s.feel === 'worse').pop();
  return last !== undefined && daysBetween(last.at, now) < LIMITS.restDays;
};

const pickRoutine = (state: State, now: Date, preview: boolean): string | null => {
  const options = routinesOn(preview)
    .filter((routine) => !isPaused(routine, state, now))
    .filter((routine) => buildSession({ ...state, routine, now, preview }).moves.length >= 3)
    .map((routine) => ({ id: routine.id, score: scoreRoutine(routine, state, now) }));
  options.sort((a, b) => b.score - a.score);
  return options[0]?.id ?? null;
};

const pickGame = (state: State): string => {
  const options = gamesOn().filter(
    (game) => game.id !== 'faces' || canQuiz(state.people).length >= PEOPLE_FOR_QUIZ,
  );
  const last = (id: GameId) => state.games[id]?.last ?? '';
  return [...options].sort((a, b) => last(a.id).localeCompare(last(b.id)))[0]!.id;
};

const pickTip = (state: State, preview: boolean): string | null => {
  const device: Device = state.device ?? 'iphone';
  const all = guidesOn(preview);
  const mine = all.filter((guide) => guide.device === device);
  const options = mine.length > 0 ? mine : all;
  const done = (guide: Guide) => state.guidesDone[guide.id] ?? '';
  return [...options].sort((a, b) => done(a).localeCompare(done(b)))[0]?.id ?? null;
};

/** One short session, one memory game and one tech tip. The same answers always give the same plan. */
export const makePlan = (state: State, now: Date, preview: boolean): Plan => {
  const items: PlanItem[] = [];
  const routine = pickRoutine(state, now, preview);
  if (routine) items.push({ kind: 'move', id: routine, done: false });
  items.push({ kind: 'game', id: pickGame(state), done: false });
  const tip = pickTip(state, preview);
  if (tip) items.push({ kind: 'tip', id: tip, done: false });
  return { day: dayKey(now), items };
};

export const describeItem = (
  item: PlanItem,
  state: State,
  now: Date,
  preview: boolean,
): { name: string; minutes: number } => {
  if (item.kind === 'move') {
    const routine = ROUTINES.find((r) => r.id === item.id)!;
    const { moves } = buildSession({ ...state, routine, now, preview });
    return { name: routine.name, minutes: minutesFor(moves.length) };
  }
  if (item.kind === 'game') {
    const game = GAMES.find((g) => g.id === item.id)!;
    return { name: game.name, minutes: game.minutes };
  }
  const guide = GUIDES.find((g) => g.id === item.id)!;
  return { name: guide.title, minutes: guide.minutes };
};

export const markDone = (plan: Plan | null, kind: PlanItem['kind'], id: string): Plan | null =>
  plan && {
    ...plan,
    items: plan.items.map((item) =>
      item.kind === kind && item.id === id ? { ...item, done: true } : item,
    ),
  };
