import { type Level, MOVES, type Move, moveById, type Strain } from '../content/moves';
import type { Routine } from '../content/routines';
import { canShow } from '../content/signoff';
import { addDays, dayKey } from '../lib/dates';
import type { Feel, Health, NextTime, Progress, SessionLog } from '../state/types';

/**
 * The limits on how the app may change someone's exercises. The physiotherapist sets these.
 * It never invents a move, never raises more than one level, and never works out what is wrong.
 */
export const LIMITS = {
  /** Days a move is left out after someone says it hurt. */
  restDays: 14,
  /** Most moves in one session, and in a gentle one. */
  moves: 6,
  gentleMoves: 4,
  /** Sessions of one routine in a row that felt worse before we stop offering it. */
  worseInARow: 2,
} as const;

/** The highest level that is safe on the answers given. Anything unanswered counts as "no". */
export const levelCap = (health: Health): Level =>
  health.fallen === false && health.canStand === true ? 2 : 0;

export const startLevel = (health: Health): Level => (levelCap(health) === 0 ? 0 : 1);

const OSTEOPOROSIS_HIDES: Strain[] = ['bend', 'twist', 'impact'];

export const hiddenStrains = (health: Health): Set<Strain> => {
  const hidden = new Set<Strain>(health.avoid);
  if (health.osteoporosis !== false) for (const strain of OSTEOPOROSIS_HIDES) hidden.add(strain);
  return hidden;
};

export const progressFor = (
  routine: string,
  progress: Record<string, Progress>,
  health: Health,
): Progress => {
  const saved = progress[routine] ?? { level: startLevel(health), gentle: false };
  return { ...saved, level: Math.min(saved.level, levelCap(health)) as Level };
};

export const isResting = (move: string, resting: Record<string, string>, now: Date): boolean =>
  resting[move] !== undefined && resting[move] > dayKey(now);

interface SessionInput {
  routine: Routine;
  health: Health;
  progress: Record<string, Progress>;
  resting: Record<string, string>;
  now: Date;
  preview?: boolean;
}

/** The moves for one session, in order. */
export const buildSession = ({
  routine,
  health,
  progress,
  resting,
  now,
  preview,
}: SessionInput): { moves: Move[]; at: Progress } => {
  const at = progressFor(routine.id, progress, health);
  const hidden = hiddenStrains(health);
  const allowed = routine.moves
    .map(moveById)
    .filter(
      (move) =>
        canShow(move, preview) &&
        move.level <= at.level &&
        !move.strain.some((strain) => hidden.has(strain)) &&
        !isResting(move.id, resting, now),
    );
  const most = at.gentle ? LIMITS.gentleMoves : LIMITS.moves;
  // Too many? Keep the first as a warm-up, then drop the easiest of the rest.
  while (allowed.length > most) {
    const lowest = Math.min(...allowed.slice(1).map((move) => move.level));
    allowed.splice(allowed.findIndex((move, i) => i > 0 && move.level === lowest), 1);
  }
  return { moves: allowed, at };
};

export const minutesFor = (moves: number): number => Math.min(10, Math.max(5, Math.round(moves * 1.3)));

/** Moves one step at most, and never above the cap. A session that felt worse never gets harder. */
export const nextProgress = (
  at: Progress,
  next: NextTime,
  feel: Feel | undefined,
  health: Health,
): Progress => {
  if (next === 'easier') {
    if (at.level > 0) return { level: (at.level - 1) as Level, gentle: at.gentle };
    return { level: 0, gentle: true };
  }
  if (next === 'harder' && feel !== 'worse') {
    if (at.gentle) return { level: at.level, gentle: false };
    return { level: Math.min(at.level + 1, levelCap(health)) as Level, gentle: false };
  }
  return at;
};

export const atTop = (at: Progress, health: Health): boolean =>
  !at.gentle && at.level >= levelCap(health);

export const restUntil = (now: Date): string => dayKey(addDays(now, LIMITS.restDays));

/** Sessions are logged newest last. */
export const worseStreak = (routine: string, sessions: SessionLog[]): number => {
  const felt = sessions.filter((s) => s.routine === routine && s.feel !== undefined);
  let count = 0;
  for (let i = felt.length - 1; i >= 0 && felt[i]!.feel === 'worse'; i--) count++;
  return count;
};

export const shouldSeeGp = (routine: string, sessions: SessionLog[]): boolean =>
  worseStreak(routine, sessions) >= LIMITS.worseInARow;

export const allMoveIds = (): string[] => MOVES.map((move) => move.id);
