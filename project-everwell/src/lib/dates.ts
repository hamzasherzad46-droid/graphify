const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "Saturday 26 December". The year is added when it is not this year. */
export const longDate = (value: Date | string, now: Date = new Date()): string => {
  const date = new Date(value);
  const base = `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? base : `${base} ${date.getFullYear()}`;
};

/** "26 December". */
export const shortDate = (date: Date): string => `${date.getDate()} ${MONTHS[date.getMonth()]}`;

export const weekdayName = (date: Date): string => DAYS[date.getDay()]!;

const partOfDay = (hour: number): string =>
  hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';

/** "Saturday morning". After midnight it's still the night before to most people, so that just says the day. */
export const dayAndPart = (date: Date): string =>
  date.getHours() < 5 ? DAYS[date.getDay()]! : `${DAYS[date.getDay()]} ${partOfDay(date.getHours())}`;

/** 12-hour time, the way people say it. */
export const clockTime = (date: Date): { time: string; half: 'am' | 'pm'; said: string } => {
  const hour = date.getHours();
  const time = `${hour % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
  const part = partOfDay(hour);
  return { time, half: hour < 12 ? 'am' : 'pm', said: `${time} ${part === 'night' ? 'at night' : `in the ${part}`}` };
};

export const monthYear = (value: string): string => {
  const date = new Date(value);
  return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

/** The person's own calendar day, never UTC. */
export const dayKey = (value: Date | string = new Date()): string => {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const daysBetween = (from: Date | string, to: Date | string): number => {
  const midnight = (value: Date | string) => {
    const date = new Date(value);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  };
  return Math.round((midnight(to) - midnight(from)) / 86_400_000);
};

export const addDays = (value: Date | string, days: number): Date => {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return date;
};

/** Monday of the week this date is in. */
export const weekStart = (value: Date | string): Date => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date;
};

export const greeting = (now: Date): string => {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  return hour < 18 ? 'Good afternoon' : 'Good evening';
};
