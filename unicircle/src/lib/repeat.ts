/** Repeating reminders: when the next one is, and which days one is on. */
import type { Reminder } from '@/data/types';
import { addDays, startOfDay, weekday } from '@/lib/date';

/**
 * Where a repeating reminder goes when it's ticked off: one step on (a day or a week), or, if that
 * has also passed, the first one still to come. A reminder for a day (no time) counts as passed
 * once that day has started.
 */
export function nextRepeat(r: Reminder, now = new Date()): string | undefined {
  if (!r.repeat || !r.due) return r.due;
  const step = r.repeat === 'daily' ? 1 : 7;
  const passed = (x: Date) => (r.timed ? x.getTime() <= now.getTime() : startOfDay(x).getTime() <= startOfDay(now).getTime());
  let d = addDays(new Date(r.due), step);
  for (let i = 0; passed(d) && i < 4000; i++) d = addDays(d, step);
  return d.toISOString();
}

/** The days a reminder is on: its date, and for a repeating one each day or week after. */
export function reminderOn(r: Reminder, day: Date): boolean {
  if (!r.due) return false;
  const due = startOfDay(new Date(r.due));
  const d = startOfDay(day);
  if (!r.repeat) return d.getTime() === due.getTime();
  if (d < due) return false;
  return r.repeat === 'daily' || weekday(d) === weekday(due);
}
