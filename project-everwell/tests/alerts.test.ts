import { describe, expect, it } from 'vitest';
import { ALERTS } from '../src/content/alerts';
import { clockTime, dayAndPart, shortDate } from '../src/lib/dates';
import { activeDays } from '../src/rules/week';
import type { SessionLog } from '../src/state/types';

describe('scam news', () => {
  it('has different stories in both lists', () => {
    expect(new Set(ALERTS.map((story) => story.id)).size).toBe(ALERTS.length);
    for (const kind of ['latest', 'trickiest'] as const)
      expect(ALERTS.filter((story) => story.kind === kind).length).toBeGreaterThan(3);
  });

  it('fits the rules the database sets for the real ones', () => {
    for (const { id, title, why, happening, spot, todo, kind, sourceDate } of ALERTS) {
      const words = [title, why ?? '', happening, ...spot, ...todo].join(' ');
      expect(words, id).not.toMatch(/https?:|www\.|\b[a-z0-9-]+\.(?:com|co\.uk|org|net|gov\.uk|police\.uk|info|link)\b/i);
      expect(id).toMatch(/^[a-z0-9-]{3,60}$/);
      expect(title.length, id).toBeLessThanOrEqual(80);
      expect(happening.length, id).toBeLessThanOrEqual(600);
      expect(spot.length, id).toBeGreaterThan(0);
      expect(todo.length, id).toBeGreaterThan(0);
      expect(sourceDate, id).toMatch(/2026/);
      if (kind === 'trickiest') expect(why?.length ?? 0, id).toBeGreaterThan(10);
    }
  });

  it('never says anything is safe, and never passes for something a person wrote', () => {
    for (const story of ALERTS) {
      expect([story.title, story.why, story.happening, ...story.spot].join(' '), story.id).not.toMatch(/\b(?:is|it’s) (?:safe|genuine)\b/i);
      expect(story.writtenBy, story.id).toBeNull();
      expect(story.published, story.id).toBeNull();
    }
  });
});

describe('the clock', () => {
  const at = (hour: number, minute: number) => new Date(2026, 11, 26, hour, minute);
  it('tells the time the way people say it', () => {
    expect(clockTime(at(0, 5))).toEqual({ time: '12:05', half: 'am', said: '12:05 at night' });
    expect(clockTime(at(9, 7))).toEqual({ time: '9:07', half: 'am', said: '9:07 in the morning' });
    expect(clockTime(at(12, 0))).toEqual({ time: '12:00', half: 'pm', said: '12:00 in the afternoon' });
    expect(clockTime(at(18, 30)).said).toBe('6:30 in the evening');
    expect(clockTime(at(23, 59))).toEqual({ time: '11:59', half: 'pm', said: '11:59 at night' });
  });
  it('says the day and the part of the day', () => {
    expect(dayAndPart(at(10, 0))).toBe('Saturday morning');
    expect(dayAndPart(at(22, 0))).toBe('Saturday night');
    expect(dayAndPart(at(2, 0))).toBe('Saturday');
    expect(shortDate(at(2, 0))).toBe('26 December');
  });
});

describe('the week strip', () => {
  it('ticks finished sessions only, from Monday to Sunday', () => {
    const log = (day: number, finished = true) =>
      ({ id: String(day), routine: 'neck', at: new Date(2026, 11, day, 10).toISOString(), finished, level: 0 }) as SessionLog;
    expect(activeDays([log(20), log(21), log(24), log(25, false), log(27)], new Date(2026, 11, 26))).toEqual([
      true, false, false, true, false, false, true,
    ]);
  });
});
