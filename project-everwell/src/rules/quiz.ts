import { addDays, dayKey } from '../lib/dates';
import type { Person } from '../state/types';

/** Days until a name comes round again. Missed names come back the same day. */
export const GAPS = [0, 1, 3, 7, 14, 30] as const;

export const afterAnswer = (person: Person, knewIt: boolean, now: Date): Person => {
  const box = knewIt ? Math.min(person.box + 1, GAPS.length - 1) : 0;
  return { ...person, box, due: dayKey(addDays(now, GAPS[box]!)) };
};

/** The quiz needs a photo to show. */
export const canQuiz = (people: Person[]): Person[] => people.filter((person) => person.photo);

/** Who to show, soonest due first, then the least well known. */
export const quizOrder = (people: Person[], now: Date, most = 6): Person[] => {
  const today = dayKey(now);
  const sorted = [...people].sort((a, b) => a.due.localeCompare(b.due) || a.box - b.box);
  const due = sorted.filter((person) => person.due <= today);
  return (due.length > 0 ? due : sorted).slice(0, most);
};
