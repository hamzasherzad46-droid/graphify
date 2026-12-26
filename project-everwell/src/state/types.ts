import type { ScamAlert } from '../content/alerts';
import type { Device } from '../content/guides';
import type { Level } from '../content/moves';
import type { Area } from '../content/routines';

export type TextSize = 'standard' | 'large' | 'largest';
export type Feel = 'better' | 'same' | 'worse';
export type NextTime = 'easier' | 'same' | 'harder';
export type Avoid = 'bend' | 'twist' | 'lift' | 'neck';
export type GameId = 'pairs' | 'recall' | 'faces' | 'next';

/** Null always means "not answered", and the rules treat that as the safest answer. */
export interface Health {
  aches: Area[];
  canStand: boolean | null;
  fallen: boolean | null;
  osteoporosis: boolean | null;
  avoid: Avoid[];
}

export interface Contact {
  name: string;
  phone: string;
}

/** When a reminder is for, on the person's own calendar and clock. */
export interface When {
  /** "2026-12-27". For one that repeats, the first time. */
  day: string;
  /** "09:30". */
  time: string;
  repeat?: 'day' | 'week';
}

/** A reminder. Without a `when` it's just something worth knowing, such as who has the spare key. */
export interface Note {
  id: string;
  text: string;
  /** When it was added. */
  at: string;
  photo?: string;
  when?: When;
  /** The day it was last ticked off. */
  done?: string;
}

export interface Person {
  id: string;
  name: string;
  fact: string;
  photo?: string;
  /** How well the name is known: 0 is new or just missed. */
  box: number;
  due: string;
}

export interface SessionLog {
  id: string;
  routine: string;
  at: string;
  level: Level;
  finished: boolean;
  feel?: Feel;
  next?: NextTime;
}

/** Where someone has got to with one routine. */
export interface Progress {
  level: Level;
  gentle: boolean;
}

export interface GameLog {
  level: number;
  plays: number;
  last: string | null;
  /** Recent results: 1 went well, -1 was a struggle, 0 in between. */
  recent: number[];
}

export type PainFeeling = 'none' | 'mild' | 'moderate' | 'severe';

export interface PainEntry {
  id: string;
  at: string;
  feeling: PainFeeling;
  note: string;
}

export interface PlanItem {
  kind: 'move' | 'game' | 'tip';
  id: string;
  done: boolean;
}

export interface Plan {
  day: string;
  items: PlanItem[];
}

export interface State {
  version: 1;
  setupDone: boolean;
  name: string;
  textSize: TextSize;
  /** Read each exercise step out without being asked. */
  speakSteps: boolean;
  device: Device | null;
  contact: Contact | null;

  /** Asked separately from everything else. Health entries are only kept after a yes. */
  healthConsent: boolean | null;
  health: Health;
  gpNoticeSeen: boolean;
  sessions: SessionLog[];
  progress: Record<string, Progress>;
  /** Moves being rested, with the day they can come back. */
  resting: Record<string, string>;
  pain: PainEntry[];
  homeCheck: Record<string, boolean>;
  checkUps: Record<string, string>;

  notes: Note[];
  people: Person[];
  games: Partial<Record<GameId, GameLog>>;
  guidesDone: Record<string, string>;
  lessonsDone: Record<string, string>;
  plan: Plan | null;
  /** Prompts already opened, so they are only offered once. */
  seen: Record<string, string>;
  /** The latest alerts from our server, kept so they can be read without the internet. */
  alerts: ScamAlert[];
  backup: { on: boolean; email: string | null; last: string | null };
}

/** Everything that says something about someone's health. */
export const HEALTH_KEYS = [
  'health',
  'gpNoticeSeen',
  'sessions',
  'progress',
  'resting',
  'pain',
  'homeCheck',
  'checkUps',
] as const satisfies readonly (keyof State)[];

export const emptyState = (): State => ({
  version: 1,
  setupDone: false,
  name: '',
  textSize: 'standard',
  speakSteps: true,
  device: null,
  contact: null,
  healthConsent: null,
  health: { aches: [], canStand: null, fallen: null, osteoporosis: null, avoid: [] },
  gpNoticeSeen: false,
  sessions: [],
  progress: {},
  resting: {},
  pain: [],
  homeCheck: {},
  checkUps: {},
  notes: [],
  people: [],
  games: {},
  guidesDone: {},
  lessonsDone: {},
  plan: null,
  seen: {},
  alerts: [],
  backup: { on: false, email: null, last: null },
});

/** What may be written to the phone or a backup. Without consent, health entries are left out. */
export const keepable = (state: State): State => {
  if (state.healthConsent === true) return state;
  const empty = emptyState();
  const copy = { ...state };
  for (const key of HEALTH_KEYS) Object.assign(copy, { [key]: empty[key] });
  return copy;
};
