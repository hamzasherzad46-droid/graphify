import { describe, expect, it } from 'vitest';
import { afterGame, dealNext, dealPairs, dealRecall, emptyLog, pairsResult } from '../src/rules/games';
import { bestNote, looksLikeQuestion, noteToSave } from '../src/rules/notes';
import { paceJob } from '../src/rules/pacing';
import { describeItem, makePlan, markDone } from '../src/rules/plan';
import { afterAnswer, quizOrder } from '../src/rules/quiz';
import { seemsStuck, startWatch, STUCK, tapped } from '../src/rules/stuck';
import { emptyState, type Note, type Person, type SessionLog, type State } from '../src/state/types';

const now = new Date(2026, 11, 26, 9);
const ready = (extra: Partial<State> = {}): State => ({
  ...emptyState(),
  health: { aches: [], canStand: true, fallen: false, osteoporosis: false, avoid: [] },
  ...extra,
});
const done = (day: number, routine: string, feel?: SessionLog['feel']): SessionLog => ({
  id: `${day}`,
  routine,
  at: new Date(2026, 11, day, 10).toISOString(),
  level: 1,
  finished: true,
  feel,
});

describe('today’s plan', () => {
  it('is one session, one game and one tech tip', () => {
    const plan = makePlan(ready(), now, true);
    expect(plan.items.map((item) => item.kind)).toEqual(['move', 'game', 'tip']);
    expect(plan.items[0]!.id).toBe('steady');
    expect(makePlan(ready(), now, true)).toEqual(plan);
  });

  it('follows the aches someone chose, without repeating the same one daily', () => {
    const state = ready();
    state.health.aches = ['knees'];
    expect(makePlan(state, now, true).items[0]!.id).toBe('knees');
    state.sessions = [done(25, 'knees', 'better')];
    expect(makePlan(state, now, true).items[0]!.id).not.toBe('knees');
  });

  it('never suggests an area nobody said was aching', () => {
    const sessions: SessionLog[] = [];
    for (let day = 1; day <= 26; day++) {
      const id = makePlan(ready({ sessions }), new Date(2026, 11, day, 9), true).items[0]!.id;
      expect(['steady', 'stretch', 'bones']).toContain(id);
      sessions.push(done(day, id));
    }
    expect(new Set(sessions.map((s) => s.routine)).size).toBeGreaterThan(1);
  });

  it('leaves a routine out after it felt worse twice', () => {
    const state = ready({ sessions: [done(20, 'knees', 'worse'), done(22, 'knees', 'worse')] });
    state.health.aches = ['knees'];
    expect(makePlan(state, now, true).items[0]!.id).not.toBe('knees');
  });

  it('has no exercises, guides or drafts in a release build', () => {
    expect(makePlan(ready(), now, false).items.map((item) => item.kind)).toEqual(['game']);
  });

  it('takes turns with games and moves on to the next guide', () => {
    const state = ready({ device: 'iphone' });
    const first = makePlan(state, now, true);
    const game = first.items[1]!.id as 'pairs';
    const tip = first.items[2]!.id;
    const next = makePlan(
      { ...state, games: { [game]: { ...emptyLog(), last: now.toISOString() } }, guidesDone: { [tip]: now.toISOString() } },
      now,
      true,
    );
    expect(next.items[1]!.id).not.toBe(game);
    expect(next.items[2]!.id).not.toBe(tip);
  });

  it('names each part and ticks it off', () => {
    const plan = makePlan(ready(), now, true);
    expect(describeItem(plan.items[0]!, ready(), now, true)).toEqual({ name: 'Steady on your feet', minutes: 8 });
    expect(markDone(plan, 'game', plan.items[1]!.id)!.items.map((i) => i.done)).toEqual([false, true, false]);
  });
});

describe('Remember this', () => {
  const note = (id: string, text: string, day = 1): Note => ({ id, text, at: new Date(2026, 11, day).toISOString() });
  const notes = [
    note('key', 'My spare key is with Jean.', 3),
    note('car', 'I parked on Level 3, near the lift.', 5),
    note('boiler', 'The boiler was serviced by Dave from Heatwise.', 7),
    note('glasses', 'My reading glasses are in the blue tin.', 9),
  ];

  it.each([
    ['Who has my spare key?', 'key'],
    ['Where did I park?', 'car'],
    ['where are my glasses', 'glasses'],
    ['Who fixed the boiler', 'boiler'],
    ['where did I leave my reading specs', 'glasses'],
  ])('%s', (question, id) => expect(bestNote(question, notes)?.id).toBe(id));

  it('says nothing rather than guess', () => {
    expect(bestNote('Where is my passport?', notes)).toBeNull();
    expect(bestNote('How do I make a video call?', notes)).toBeNull();
    expect(bestNote('what', notes)).toBeNull();
  });

  it('uses the newest when something was said twice', () => {
    expect(bestNote('Who has my spare key', [...notes, note('new', 'My spare key is with Tom.', 20)])?.id).toBe('new');
  });

  it('knows when it is being asked to remember', () => {
    expect(noteToSave('Remember that my spare key is with Jean')).toBe('My spare key is with Jean.');
    expect(noteToSave("don't forget the car's on level 3")).toBe('The car’s on level 3.');
    expect(noteToSave('I’ve put the passports in the desk')).toBe('I’ve put the passports in the desk.');
    expect(noteToSave('Who has my spare key?')).toBeNull();
    expect(noteToSave('remember where I put my keys')).toBeNull();
    expect(looksLikeQuestion('who has my key')).toBe(true);
  });
});

describe('games and names', () => {
  it('gets harder or easier only after two alike', () => {
    let log = afterGame(undefined, 1, now);
    expect(log.level).toBe(0);
    log = afterGame(log, 1, now);
    expect(log.level).toBe(1);
    log = afterGame(afterGame(log, 1, now), -1, now);
    expect(log.level).toBe(1);
    expect(afterGame(log, -1, now).level).toBe(0);
  });

  it('deals fair games at every level', () => {
    for (let level = 0; level <= 3; level++)
      for (let i = 0; i < 40; i++) {
        const cards = dealPairs(level);
        expect(new Set(cards.map((c) => c.word)).size * 2).toBe(cards.length);
        const { learn, choices } = dealRecall(level);
        expect(learn.every((word) => choices.includes(word))).toBe(true);
        expect(new Set(choices).size).toBe(choices.length);
        for (const puzzle of dealNext(level)) {
          expect(new Set(puzzle.choices).size).toBe(3);
          expect(puzzle.choices).toContain(puzzle.answer);
        }
      }
    expect(pairsResult(4, 5)).toBe(1);
    expect(pairsResult(4, 20)).toBe(-1);
  });

  it('brings missed names back sooner', () => {
    const person = (id: string): Person => ({ id, name: id, fact: '', box: 0, due: '2026-12-26' });
    const knew = afterAnswer(afterAnswer(person('Jean'), true, now), true, now);
    const missed = afterAnswer(knew, false, now);
    expect(knew.due).toBe('2026-12-29');
    expect(missed.due).toBe('2026-12-26');
    expect(quizOrder([knew, person('Tom')], now).map((p) => p.id)).toEqual(['Tom']);
    expect(quizOrder([knew], now)).toHaveLength(1);
  });
});

describe('small helpers', () => {
  it('splits a job into parts with rests', () => {
    expect(paceJob(60, 25)).toEqual([
      { work: 20, rest: 10 },
      { work: 20, rest: 10 },
      { work: 20, rest: 0 },
    ]);
    for (const job of [10, 30, 45, 120])
      for (const ache of [5, 10, 20, 60]) {
        const parts = paceJob(job, ache);
        expect(parts.reduce((sum, p) => sum + p.work, 0)).toBe(job);
        expect(Math.max(...parts.map((p) => p.work))).toBeLessThanOrEqual(Math.max(5, ache));
      }
  });

  it('offers help once, after missed taps or a long pause', () => {
    let watch = startWatch(0);
    for (let i = 1; i <= STUCK.taps; i++) watch = tapped(watch, false, i * 500);
    expect(seemsStuck(watch, false, 2500)).toBe(true);
    expect(seemsStuck({ ...watch, offered: true }, true, 1e9)).toBe(false);
    expect(seemsStuck(tapped(watch, true, 2600), false, 2700)).toBe(false);
    expect(seemsStuck(startWatch(0), true, STUCK.pause)).toBe(true);
    expect(seemsStuck(startWatch(0), false, STUCK.pause * 5)).toBe(false);
  });
});
