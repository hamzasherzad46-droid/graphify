import { PREVIEW } from '../config';
import type { Move } from '../content/moves';
import { dayKey } from '../lib/dates';
import { newId } from '../lib/id';
import { afterGame } from '../rules/games';
import { nextProgress, progressFor, restUntil } from '../rules/movement';
import { tidyNote, tidyTask } from '../rules/notes';
import { makePlan, markDone } from '../rules/plan';
import { tick } from '../rules/reminders';
import { afterAnswer } from '../rules/quiz';
import { offerUndo } from './live';
import { getState, setState } from './store';
import {
  emptyState,
  type Feel,
  type GameId,
  type Health,
  HEALTH_KEYS,
  type NextTime,
  type Note,
  type PainFeeling,
  type Person,
  type PlanItem,
  type State,
  type When,
} from './types';

/** Makes a new plan each day, and leaves today's alone. */
export const refreshPlan = (now: Date = new Date()): void => {
  if (getState().plan?.day !== dayKey(now)) setState((state) => ({ plan: makePlan(state, now, PREVIEW) }));
};

export const finishItem = (kind: PlanItem['kind'], id: string): void =>
  setState((state) => ({ plan: markDone(state.plan, kind, id) }));

/** New answers can change what's safe, so today's plan is made again unless it has been started. */
export const setHealth = (change: Partial<Health>): void =>
  setState((state) => ({
    health: { ...state.health, ...change },
    plan: state.plan?.items.some((item) => item.done) ? state.plan : null,
  }));

export const setHealthConsent = (yes: boolean): void => {
  if (yes) return setState({ healthConsent: true });
  const empty = emptyState();
  const cleared: Partial<State> = { healthConsent: false, plan: null };
  for (const key of HEALTH_KEYS) Object.assign(cleared, { [key]: empty[key] });
  setState(cleared);
};

export const logSession = (routine: string, finished: boolean): string => {
  const id = newId();
  setState((state) => ({
    sessions: [
      ...state.sessions,
      {
        id,
        routine,
        at: new Date().toISOString(),
        level: progressFor(routine, state.progress, state.health).level,
        finished,
      },
    ].slice(-400),
    plan: finished ? markDone(state.plan, 'move', routine) : state.plan,
  }));
  return id;
};

/** Saves the three answers from the end of a session and applies the physiotherapist's limits. */
export const reviewSession = (log: string, feel: Feel, hurt: Move[], next: NextTime): void =>
  setState((state) => {
    const session = state.sessions.find((s) => s.id === log);
    if (!session) return {};
    const until = restUntil(new Date());
    const at = progressFor(session.routine, state.progress, state.health);
    return {
      sessions: state.sessions.map((s) => (s.id === log ? { ...s, feel, next } : s)),
      progress: { ...state.progress, [session.routine]: nextProgress(at, next, feel, state.health) },
      resting: { ...state.resting, ...Object.fromEntries(hurt.map((move) => [move.id, until])) },
    };
  });

export const addNote = (text: string, when?: When): Note => {
  const note: Note = { id: newId(), text: when ? tidyTask(text) : tidyNote(text), at: new Date().toISOString(), when };
  setState((state) => ({ notes: [...state.notes, note] }));
  return note;
};

export const changeNote = (id: string, change: Partial<Note>): void =>
  setState((state) => ({
    notes: state.notes.map((note) => (note.id === id ? { ...note, ...change } : note)),
  }));

/** Ticks a reminder off, or takes the tick away again. */
export const tickNote = (id: string): void =>
  setState((state) => ({ notes: state.notes.map((note) => (note.id === id ? tick(note, new Date()) : note)) }));

/** Puts something back where it was. */
const restoreAt = <T>(list: T[], item: T, at: number): T[] => [...list.slice(0, at), item, ...list.slice(at)];

export const removeNote = (id: string): void => {
  const at = getState().notes.findIndex((note) => note.id === id);
  const note = getState().notes[at];
  if (!note) return;
  setState((state) => ({ notes: state.notes.filter((n) => n.id !== id) }));
  offerUndo('Deleted', () => setState((state) => ({ notes: restoreAt(state.notes, note, at) })));
};

export const savePerson = (person: Omit<Person, 'box' | 'due'>): void =>
  setState((state) => {
    const known = state.people.find((p) => p.id === person.id);
    return known
      ? { people: state.people.map((p) => (p === known ? { ...known, ...person } : p)) }
      : { people: [...state.people, { ...person, box: 0, due: dayKey() }] };
  });

export const removePerson = (id: string): void => {
  const at = getState().people.findIndex((person) => person.id === id);
  const person = getState().people[at];
  if (!person) return;
  setState((state) => ({ people: state.people.filter((p) => p.id !== id) }));
  offerUndo(`${person.name} removed`, () =>
    setState((state) => ({ people: restoreAt(state.people, person, at) })),
  );
};

export const answerPerson = (id: string, knewIt: boolean): void =>
  setState((state) => ({
    people: state.people.map((person) =>
      person.id === id ? afterAnswer(person, knewIt, new Date()) : person,
    ),
  }));

export const finishGame = (id: GameId, result: -1 | 0 | 1): void =>
  setState((state) => ({
    games: { ...state.games, [id]: afterGame(state.games[id], result, new Date()) },
    plan: markDone(state.plan, 'game', id),
  }));

export const finishGuide = (id: string): void =>
  setState((state) => ({
    guidesDone: { ...state.guidesDone, [id]: new Date().toISOString() },
    plan: markDone(state.plan, 'tip', id),
  }));

export const finishLesson = (id: string): void =>
  setState((state) => ({ lessonsDone: { ...state.lessonsDone, [id]: new Date().toISOString() } }));

export const addPain = (feeling: PainFeeling, note: string): void =>
  setState((state) => ({
    pain: [...state.pain, { id: newId(), at: new Date().toISOString(), feeling, note: note.trim() }],
  }));

export const removePain = (id: string): void => {
  const at = getState().pain.findIndex((entry) => entry.id === id);
  const entry = getState().pain[at];
  if (!entry) return;
  setState((state) => ({ pain: state.pain.filter((e) => e.id !== id) }));
  offerUndo('Deleted', () => setState((state) => ({ pain: restoreAt(state.pain, entry, at) })));
};

export const markSeen = (id: string): void =>
  setState((state) => ({ seen: { ...state.seen, [id]: new Date().toISOString() } }));
