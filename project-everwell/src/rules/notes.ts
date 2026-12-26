import type { Note } from '../state/types';
import { tidy } from './text';

const STOP = new Set(
  `a an and are as at be been by can could did do does for from get give gave go got had has have he her him his how i i'd i'll i'm i've if in into is it it's its keep kept last leave left let's me mine my need of off on or our out please put remember remind said say she should so some tell that that's the their them then there these they thing this to told up us was we were what what's when where where's which who who's whose why will with would you your called name names`.split(
    ' ',
  ),
);

/** Crude on purpose: "keys" and "key" match, "parked" and "parking" match. */
const stem = (word: string): string => {
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
};

const SAME: Record<string, string> = {
  automobile: 'car',
  telly: 'tv',
  television: 'tv',
  fella: 'man',
  bloke: 'man',
  guy: 'man',
  specs: 'glasses',
  spectacles: 'glasses',
  medication: 'medicine',
  tablet: 'medicine',
  pill: 'medicine',
};

export const keywords = (text: string): string[] => [
  ...new Set(
    tidy(text)
      .replace(/'s\b/g, '')
      .split(/[^a-z0-9']+/)
      .filter((word) => word.length > 1 && !STOP.has(word))
      .map((word) => stem(SAME[word] ?? SAME[stem(word)] ?? word)),
  ),
];

export interface Found {
  note: Note;
  score: number;
}

/**
 * Looks through saved notes on the phone, with no internet. Rare words count for more.
 * A score of 1 means every word in the question was in the note.
 */
export const searchNotes = (question: string, notes: Note[]): Found[] => {
  const wanted = keywords(question);
  if (wanted.length === 0) return [];
  const indexed = notes.map((note) => ({ note, words: new Set(keywords(note.text)) }));
  const weight = (word: string) => {
    const seen = Math.max(1, indexed.filter(({ words }) => words.has(word)).length);
    return Math.log(1 + (indexed.length + 1) / seen);
  };
  const total = wanted.reduce((sum, word) => sum + weight(word), 0);
  return indexed
    .map(({ note, words }) => ({
      note,
      score: wanted.reduce((sum, word) => sum + (words.has(word) ? weight(word) : 0), 0) / total,
    }))
    .filter((found) => found.score > 0)
    .sort((a, b) => b.score - a.score || b.note.at.localeCompare(a.note.at));
};

/** "Who", "where" and "when" are nearly always about something saved, so half a match will do. */
const needed = (question: string): number => (/^(?:who|whose|where|when)\b/i.test(question.trim()) ? 0.49 : 0.65);

/** The best match, or null when the app should say it doesn't know. The newest wins a tie. */
export const bestNote = (question: string, notes: Note[]): Note | null => {
  const first = searchNotes(question, notes)[0];
  return first && first.score >= needed(question) ? first.note : null;
};

const SAVE =
  /^(?:(?:can|could|would) you )?(?:please )?(?:remember|don'?t (?:let me )?forget|make a note|note down|write down|save)(?: (?:this|that|to))?[:,]?\s+/;

/** "Remember that my spare key is with Jean" becomes "My spare key is with Jean." */
export const noteToSave = (said: string): string | null => {
  const straight = said.trim().replace(/[\u2018\u2019]/g, "'");
  const match = SAVE.exec(straight.toLowerCase());
  const statement = match
    ? straight.slice(match[0].length)
    : /^i(?:'ve| have)? (?:put|left|parked|hid|lent|gave)\b/i.test(straight) && !straight.endsWith('?')
      ? straight
      : null;
  if (!statement || statement.length < 4 || /^(?:when|where|who|what|how)\b/i.test(statement)) return null;
  return tidyNote(statement);
};

export const tidyNote = (text: string): string => {
  const clean = text.trim().replace(/\s+/g, ' ').replace(/'/g, '’');
  const upper = clean.charAt(0).toUpperCase() + clean.slice(1);
  return /[.!?]$/.test(upper) ? upper : `${upper}.`;
};

/** A job reads better without a full stop: "Ring the surgery". */
export const tidyTask = (text: string): string => tidyNote(text).replace(/\.$/, '');

export const looksLikeQuestion = (said: string): boolean =>
  /\?\s*$|^(?:who|where|what|when|which|why|how|did|do|does|is|are|was|has|have|can|could|will|find|remind me|tell me)\b/i.test(
    said.trim(),
  );
