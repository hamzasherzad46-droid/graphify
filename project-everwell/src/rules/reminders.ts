import { addDays, clockTime, dayKey, daysBetween, longDate, weekdayName } from '../lib/dates';
import type { Note, When } from '../state/types';
import { tidyTask } from './notes';

/** A calendar day and a clock time as a real moment on this phone. */
export const moment = (day: string, time: string): Date => {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const [hour, minute] = time.split(':').map(Number) as [number, number];
  return new Date(year, month - 1, date, hour, minute);
};

/** The day this is next for. A missed daily or weekly one just comes round again. */
export const dayFor = ({ day, repeat }: When, now: Date): string => {
  const today = dayKey(now);
  if (!repeat || day >= today) return day;
  if (repeat === 'day') return today;
  const behind = daysBetween(moment(day, '12:00'), now);
  return dayKey(addDays(now, (7 - (behind % 7)) % 7));
};

export const isDone = (note: Note, now: Date): boolean =>
  note.when?.repeat ? note.done === dayFor(note.when, now) : note.done !== undefined;

export const tick = (note: Note, now: Date): Note => {
  if (isDone(note, now)) return { ...note, done: undefined };
  return { ...note, done: note.when?.repeat ? dayFor(note.when, now) : dayKey(now) };
};

export interface Sorted {
  /** For today, or missed and still to do. Ones ticked off today stay until tomorrow. */
  today: Note[];
  soon: Note[];
  /** No day, just worth knowing. Newest first. */
  know: Note[];
}

export const sortReminders = (notes: Note[], now: Date): Sorted => {
  const today = dayKey(now);
  const dated = notes
    .filter((note) => note.when && (note.when.repeat || !note.done || note.done === today))
    .map((note) => ({ note, key: `${dayFor(note.when!, now)} ${note.when!.time}` }))
    .sort((a, b) => a.key.localeCompare(b.key));
  const isToday = ({ note, key }: { note: Note; key: string }) => key.slice(0, 10) <= today || note.done === today;
  return {
    today: dated.filter(isToday).map(({ note }) => note),
    soon: dated.filter((item) => !isToday(item)).map(({ note }) => note),
    know: notes.filter((note) => !note.when).reverse(),
  };
};

export const timeWords = (time: string): string => {
  const { time: digits, half } = clockTime(moment('2026-01-01', time));
  return `${digits}\u00A0${half}`; // The two never split over a line.
};

/** "Tomorrow", "Yesterday" or "Thursday 31 December". */
export const dayWords = (day: string, now: Date): string => {
  const away = daysBetween(now, moment(day, '12:00'));
  return away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : away === -1 ? 'Yesterday' : longDate(moment(day, '12:00'), now);
};

/** Short enough to sit under a reminder: "Every Thursday, 10:00 am". */
export const whenWords = (when: When, now: Date): string => {
  const day =
    when.repeat === 'day'
      ? 'Every day'
      : when.repeat === 'week'
        ? `Every ${weekdayName(moment(when.day, '12:00'))}`
        : dayWords(when.day, now);
  return `${day}, ${timeWords(when.time)}`;
};

/** Read back before saving: "We’ll remind you tomorrow at 9:00 am." */
export const promise = (when: When, now: Date): string => {
  const [day, time] = whenWords(when, now).split(', ') as [string, string];
  const said = /^(?:Today|Tomorrow|Every)/.test(day) ? day.charAt(0).toLowerCase() + day.slice(1) : `on ${day}`;
  return `We’ll remind you ${said} at ${time}.`;
};

export const hasGone = (when: When, now: Date): boolean => !when.repeat && moment(when.day, when.time) <= now;

const pad = (n: number): string => String(n).padStart(2, '0');

/** Moves a time along in quarter hours, stopping at each end of the day. */
export const moveTime = (time: string, by: number): string => {
  const [hour, minute] = time.split(':').map(Number) as [number, number];
  const now = hour * 60 + minute;
  const next = by > 0 ? Math.floor(now / 15) * 15 + 15 : Math.ceil(now / 15) * 15 - 15;
  const kept = Math.min(23 * 60 + 45, Math.max(0, next));
  return `${pad(Math.floor(kept / 60))}:${pad(kept % 60)}`;
};

/** The next whole hour with at least half an hour to spare, or 9 in the morning for any other day. */
export const goodTime = (day: string, now: Date): string => {
  if (day !== dayKey(now)) return '09:00';
  const later = new Date(now.getTime() + 90 * 60_000);
  return dayKey(later) === day ? `${pad(later.getHours())}:00` : '23:45';
};

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const HOUR = `(\\d{1,2}|${Object.keys(NUMBERS).join('|')})`;
const PARTS: Record<string, string> = { morning: '09:00', lunchtime: '12:00', midday: '12:00', noon: '12:00', afternoon: '14:00', teatime: '17:00', evening: '18:00', tonight: '19:00', night: '20:00' };
const ASKS =
  /^(?:please )?(?:(?:can|could|will|would) you )?(?:please )?(?:remind me|don'?t (?:let me )?forget|remember|i (?:need|have) to remember)(?: (?:please))?\s+(to|about|that i (?:need|have) to)\s+/i;

export interface Heard {
  text: string;
  when?: When;
}

/**
 * "Remind me to ring the surgery tomorrow at 9" becomes "Ring the surgery", tomorrow, 9:00 am.
 * Plain rules, on the phone. What it makes of the words is always shown before anything is saved.
 */
export const readReminder = (said: string, now: Date = new Date()): Heard | null => {
  const straight = said.trim().replace(/[\u2018\u2019]/g, "'").replace(/[.?!]+$/, '').replace(/\s+/g, ' ');
  const match = ASKS.exec(straight);
  // "Remember about" and "remember to" are jobs. "Remember that my key is with Jean" is something to know.
  if (!match) return null;
  let text = straight.slice(match[0].length);
  const take = (pattern: string): RegExpExecArray | null => {
    const found = new RegExp(`(?:^|\\s)(?:${pattern})(?=$|[\\s,])`, 'i').exec(text);
    if (found) text = `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`.replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
    return found;
  };
  const number = (word: string): number => NUMBERS[word.toLowerCase()] ?? Number(word);

  const soon = take(`in (?:(an?|\\d{1,3}|${Object.keys(NUMBERS).join('|')}) (minutes?|hours?)|(half an hour))`);
  if (soon) {
    const count = soon[3] ? 30 : /^an?$/i.test(soon[1]!) ? 1 : number(soon[1]!);
    const later = new Date(now.getTime() + count * (soon[3] || /^min/i.test(soon[2]!) ? 1 : 60) * 60_000);
    return { text: tidyTask(text), when: { day: dayKey(later), time: `${pad(later.getHours())}:${pad(later.getMinutes())}` } };
  }

  let day: string | undefined;
  let repeat: When['repeat'];
  let part: string | undefined;
  const nextOn = (name: string): string => {
    const ahead = (WEEKDAYS.indexOf(name.toLowerCase()) - now.getDay() + 7) % 7;
    return dayKey(addDays(now, ahead === 0 ? 7 : ahead));
  };
  const daily = take(`(?:every|each) (?:single )?(day|morning|lunchtime|afternoon|evening|night)`);
  if (daily) {
    repeat = 'day';
    day = dayKey(now);
    if (daily[1]!.toLowerCase() !== 'day') part = daily[1]!.toLowerCase();
  }
  const weekly = daily ? null : take(`(?:every|each) (${WEEKDAYS.join('|')})|on (${WEEKDAYS.join('|')})s`);
  if (weekly) {
    repeat = 'week';
    day = nextOn((weekly[1] ?? weekly[2])!);
  }
  if (!repeat) {
    const named = take(`(?:on |this |next )?(${WEEKDAYS.join('|')})`);
    if (named) day = nextOn(named[1]!);
    else if (take('tomorrow')) day = dayKey(addDays(now, 1));
    else if (take('today')) day = dayKey(now);
  }
  const spoken = part ? null : take(`(?:in the |this |at )?(morning|lunchtime|midday|noon|afternoon|teatime|evening|tonight|night)`);
  if (spoken) part = spoken[1]!.toLowerCase();

  let time: string | undefined;
  let sure = false;
  const past = take(`(?:at |by )?(half past|quarter past|quarter to) ${HOUR}(?: ?(am|pm|o'clock))?`);
  const at = past ? null : take(`(?:at |by )${HOUR}(?:[:.](\\d{2}))?(?: ?(am|pm|a\\.m|p\\.m|o'clock))?|(\\d{1,2})(?:[:.](\\d{2}))? ?(am|pm)`);
  if (past || at) {
    let hour = number((past ? past[2] : (at![1] ?? at![4]))!);
    let minute = past ? 0 : Number(at![2] ?? at![5] ?? 0);
    const half = (past ? past[3] : (at![3] ?? at![6]))?.toLowerCase().replace('.', '');
    if (past) {
      const kind = past[1]!.toLowerCase();
      minute = kind === 'half past' ? 30 : kind === 'quarter past' ? 15 : 45;
      if (kind === 'quarter to') hour -= 1;
    }
    if (hour <= 23 && minute <= 59) {
      const late = part !== undefined && /afternoon|teatime|evening|tonight|night/.test(part);
      if (half === 'pm' || (!half && late)) hour = hour < 12 ? hour + 12 : hour;
      else if (half === 'am') hour = hour === 12 ? 0 : hour;
      // "At 3" is hardly ever the middle of the night.
      else if (!half && part !== 'morning' && hour >= 0 && hour < 7) hour += 12;
      else sure = Boolean(half) || part !== undefined || hour > 12;
      time = `${pad(hour)}:${pad(minute)}`;
    }
  }
  time ??= part && PARTS[part];

  if (!text) return null;
  if (!day && !time) return { text: tidyTask(text) };
  day ??= dayKey(now);
  time ??= goodTime(day, now);
  if (!repeat && day === dayKey(now) && moment(day, time) <= now) {
    const [hour, minute] = time.split(':').map(Number) as [number, number];
    const evening = `${pad(hour + 12)}:${pad(minute)}`;
    // "At 9", said at 3 in the afternoon, means tonight.
    if (!sure && hour < 12 && moment(day, evening) > now) time = evening;
    else day = dayKey(addDays(now, 1));
  }
  return { text: tidyTask(text), when: { day, time, ...(repeat ? { repeat } : {}) } };
};
