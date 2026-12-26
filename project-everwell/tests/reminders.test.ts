import { describe, expect, it } from 'vitest';
import {
  goodTime,
  hasGone,
  isDone,
  moveTime,
  promise,
  readReminder,
  sortReminders,
  tick,
  whenWords,
} from '../src/rules/reminders';
import type { Note } from '../src/state/types';

/** A Saturday afternoon. */
const now = new Date(2026, 11, 26, 15, 0);
const note = (id: string, more: Partial<Note> = {}): Note => ({ id, text: id, at: now.toISOString(), ...more });
const plain = (words: string) => words.replace(/\u00A0/g, ' ');

describe('understanding a reminder', () => {
  const heard = (said: string) => {
    const got = readReminder(said, now);
    return got && [got.text, got.when && plain(whenWords(got.when, now))];
  };
  it.each([
    ['Remind me to ring the surgery tomorrow at 9', 'Ring the surgery', 'Tomorrow, 9:00 am'],
    ['remind me to put the bins out every Sunday at 7pm', 'Put the bins out', 'Every Sunday, 7:00 pm'],
    ['Please remind me to water the plants every morning', 'Water the plants', 'Every day, 9:00 am'],
    ['Remind me to ring Pat at 4', 'Ring Pat', 'Today, 4:00 pm'],
    ['Remind me to ring Pat at half past 9', 'Ring Pat', 'Today, 9:30 pm'],
    ['Remind me to ring Pat at 9 in the morning', 'Ring Pat', 'Tomorrow, 9:00 am'],
    ['Remind me to ring Pat at 2pm', 'Ring Pat', 'Tomorrow, 2:00 pm'],
    ['Remind me about the eye test on Thursday at quarter past eleven', 'The eye test', 'Thursday 31 December, 11:15 am'],
    ['Remind me to take the pie out in 20 minutes', 'Take the pie out', 'Today, 3:20 pm'],
    ['Don’t let me forget to post the card on Saturday', 'Post the card', 'Saturday 2 January 2027, 9:00 am'],
  ])('%s', (said, text, when) => expect(heard(said)).toEqual([text, when]));

  it('keeps one with no day as something to choose a day for', () =>
    expect(readReminder('Remind me to buy stamps', now)).toEqual({ text: 'Buy stamps' }));

  it('leaves facts and questions alone', () => {
    for (const said of ['Remember that my key is with Jean', 'Who has my spare key?', 'Remind me', 'My neck is stiff'])
      expect(readReminder(said, now), said).toBeNull();
  });
});

describe('the list', () => {
  const daily = note('daily', { when: { day: '2026-12-20', time: '08:00', repeat: 'day' } });
  const missed = note('missed', { when: { day: '2026-12-24', time: '10:00' } });
  const later = note('later', { when: { day: '2026-12-26', time: '18:00' } });
  const weekly = note('weekly', { when: { day: '2026-12-20', time: '19:00', repeat: 'week' } });
  const far = note('far', { when: { day: '2027-01-04', time: '09:00' } });
  const fact = note('fact');
  const ids = (list: Note[]) => list.map(({ id }) => id);

  it('puts missed ones first, then today, then what’s coming', () => {
    const { today, soon, know } = sortReminders([far, weekly, fact, later, daily, missed], now);
    expect(ids(today)).toEqual(['missed', 'daily', 'later']);
    expect(ids(soon)).toEqual(['weekly', 'far']);
    expect(ids(know)).toEqual(['fact']);
  });

  it('keeps a done one until tomorrow, and can undo it', () => {
    const done = tick(later, now);
    expect(isDone(done, now)).toBe(true);
    expect(ids(sortReminders([done], now).today)).toEqual(['later']);
    const tomorrow = new Date(2026, 11, 27, 9, 0);
    expect(sortReminders([done], tomorrow)).toEqual({ today: [], soon: [], know: [] });
    expect(isDone(tick(done, now), now)).toBe(false);
  });

  it('brings a repeating one back when it comes round again', () => {
    const done = tick(daily, now);
    expect(isDone(done, now)).toBe(true);
    expect(isDone(done, new Date(2026, 11, 27, 9, 0))).toBe(false);
    const week = tick(weekly, new Date(2026, 11, 27, 20, 0));
    expect(isDone(week, new Date(2026, 11, 27, 21, 0))).toBe(true);
    expect(isDone(week, new Date(2026, 11, 28, 9, 0))).toBe(false);
  });
});

describe('choosing a time', () => {
  it('says it back plainly', () => {
    expect(plain(promise({ day: '2026-12-27', time: '09:00' }, now))).toBe('We’ll remind you tomorrow at 9:00 am.');
    expect(plain(promise({ day: '2026-12-31', time: '11:15' }, now))).toBe('We’ll remind you on Thursday 31 December at 11:15 am.');
    expect(plain(promise({ day: '2026-12-27', time: '19:00', repeat: 'week' }, now))).toBe('We’ll remind you every Sunday at 7:00 pm.');
  });

  it('moves in quarter hours and stops at each end of the day', () => {
    expect(moveTime('09:00', 1)).toBe('09:15');
    expect(moveTime('09:20', -1)).toBe('09:15');
    expect(moveTime('00:00', -1)).toBe('00:00');
    expect(moveTime('23:45', 1)).toBe('23:45');
  });

  it('offers a time still to come, and knows when one has gone', () => {
    expect(goodTime('2026-12-26', now)).toBe('16:00');
    expect(goodTime('2026-12-27', now)).toBe('09:00');
    expect(hasGone({ day: '2026-12-26', time: goodTime('2026-12-26', new Date(2026, 11, 26, 23, 20)) }, new Date(2026, 11, 26, 23, 20))).toBe(false);
    expect(hasGone({ day: '2026-12-26', time: '14:00' }, now)).toBe(true);
    expect(hasGone({ day: '2026-12-26', time: '14:00', repeat: 'day' }, now)).toBe(false);
  });
});
