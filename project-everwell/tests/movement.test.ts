import { describe, expect, it } from 'vitest';
import { ROUTINES } from '../src/content/routines';
import { moveById, MOVES } from '../src/content/moves';
import {
  buildSession,
  levelCap,
  LIMITS,
  nextProgress,
  restUntil,
  shouldSeeGp,
  startLevel,
} from '../src/rules/movement';
import { weekSoFar } from '../src/rules/week';
import { emptyState, type Health, type SessionLog } from '../src/state/types';

const now = new Date(2026, 11, 26, 9);
const well: Health = { aches: [], canStand: true, fallen: false, osteoporosis: false, avoid: [] };
const unanswered = emptyState().health;
const session = (health: Health, id: string, extra = {}) =>
  buildSession({
    routine: ROUTINES.find((r) => r.id === id)!,
    health,
    progress: {},
    resting: {},
    now,
    preview: true,
    ...extra,
  });

describe('levels', () => {
  it('stays seated unless someone says they can stand and hasn’t fallen', () => {
    expect(levelCap(unanswered)).toBe(0);
    expect(levelCap({ ...well, fallen: true })).toBe(0);
    expect(levelCap({ ...well, fallen: null })).toBe(0);
    expect(levelCap({ ...well, canStand: null })).toBe(0);
    expect(levelCap(well)).toBe(2);
    expect(startLevel(well)).toBe(1);
  });

  it('gives only seated moves to anyone who skipped the questions', () => {
    for (const routine of ROUTINES)
      expect(session(unanswered, routine.id).moves.every((move) => move.level === 0)).toBe(true);
  });

  it('drops back to seated as soon as someone says they have fallen', () => {
    const progress = { steady: { level: 2 as const, gentle: false } };
    expect(session({ ...well, fallen: true }, 'steady', { progress }).at.level).toBe(0);
  });

  it('moves one step at a time, inside the limits', () => {
    const at = { level: 1 as const, gentle: false };
    expect(nextProgress(at, 'harder', 'same', well).level).toBe(2);
    expect(nextProgress({ level: 2, gentle: false }, 'harder', 'better', well).level).toBe(2);
    expect(nextProgress(at, 'easier', 'same', well).level).toBe(0);
    expect(nextProgress({ level: 0, gentle: false }, 'easier', 'same', well)).toEqual({ level: 0, gentle: true });
    expect(nextProgress({ level: 0, gentle: true }, 'harder', 'same', well)).toEqual({ level: 0, gentle: false });
    expect(nextProgress({ level: 0, gentle: false }, 'harder', 'better', unanswered).level).toBe(0);
  });

  it('never gets harder after a session that felt worse', () => {
    const at = { level: 1 as const, gentle: false };
    expect(nextProgress(at, 'harder', 'worse', well)).toEqual(at);
  });
});

describe('which moves', () => {
  it('hides unsuitable moves for osteoporosis, and when it was not answered', () => {
    for (const osteoporosis of [true, null])
      for (const routine of ROUTINES)
        for (const move of session({ ...well, osteoporosis }, routine.id, {
          progress: { [routine.id]: { level: 2, gentle: false } },
        }).moves)
          expect(move.strain.filter((s) => ['bend', 'twist', 'impact'].includes(s))).toEqual([]);
  });

  it('hides moves someone was told to avoid', () => {
    const moves = session({ ...well, avoid: ['neck'] }, 'neck').moves;
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.some((move) => move.strain.includes('neck'))).toBe(false);
  });

  it('rests a move that hurt for 14 days, then brings it back', () => {
    const resting = { 'sit-to-stand': restUntil(now) };
    const ids = (at: Date) => session(well, 'steady', { resting, now: at }).moves.map((m) => m.id);
    expect(ids(now)).not.toContain('sit-to-stand');
    expect(ids(new Date(2027, 0, 8, 9))).not.toContain('sit-to-stand');
    expect(ids(new Date(2027, 0, 9, 9))).toContain('sit-to-stand');
  });

  it('keeps sessions short, with a seated warm-up first', () => {
    for (const routine of ROUTINES)
      for (const level of [0, 1, 2] as const)
        for (const gentle of [true, false]) {
          const { moves } = session(well, routine.id, { progress: { [routine.id]: { level, gentle } } });
          expect(moves.length).toBeGreaterThanOrEqual(3);
          expect(moves.length).toBeLessThanOrEqual(gentle ? LIMITS.gentleMoves : LIMITS.moves);
          expect(moves[0]!.level).toBe(0);
        }
  });

  it('shows nothing at all in a release build until it is approved', () => {
    for (const routine of ROUTINES)
      expect(session(well, routine.id, { preview: false }).moves).toEqual([]);
  });

  it('only lists moves that exist, and every move has a source', () => {
    for (const routine of ROUTINES) for (const id of routine.moves) expect(moveById(id).id).toBe(id);
    for (const move of MOVES) expect(move.sources.length).toBeGreaterThan(0);
  });
});

describe('looking back', () => {
  const log = (day: number, routine: string, feel?: SessionLog['feel'], finished = true): SessionLog => ({
    id: `${day}${routine}`,
    routine,
    at: new Date(2026, 11, day, 10).toISOString(),
    level: 1,
    finished,
    feel,
  });

  it('suggests a GP after two sessions running that felt worse', () => {
    expect(shouldSeeGp('back', [log(20, 'back', 'worse')])).toBe(false);
    expect(shouldSeeGp('back', [log(20, 'back', 'worse'), log(22, 'back', 'worse')])).toBe(true);
    expect(shouldSeeGp('back', [log(20, 'back', 'worse'), log(22, 'back', 'better')])).toBe(false);
  });

  it('counts days from Monday, once each', () => {
    const logs = [log(20, 'steady'), log(21, 'steady'), log(23, 'steady'), log(23, 'stretch'), log(24, 'neck', undefined, false)];
    expect(weekSoFar(logs, now)).toEqual({ active: 2, strength: 2, balance: 2, flexibility: 1 });
  });
});
