import type { GameId, GameLog } from '../state/types';

export type Random = () => number;

export const shuffle = <T>(items: readonly T[], random: Random = Math.random): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
};

export const TOP_LEVEL = 3;

export const emptyLog = (): GameLog => ({ level: 0, plays: 0, last: null, recent: [] });

/** Difficulty moves quietly, one step at a time, only after two games that went the same way. */
export const afterGame = (log: GameLog | undefined, result: -1 | 0 | 1, now: Date): GameLog => {
  const before = log ?? emptyLog();
  const recent = [...before.recent, result].slice(-2);
  const same = recent.length === 2 && recent[0] === result && result !== 0;
  return {
    level: same ? Math.min(TOP_LEVEL, Math.max(0, before.level + result)) : before.level,
    plays: before.plays + 1,
    last: now.toISOString(),
    recent: same ? [] : recent,
  };
};

export const WORDS = [
  'Teapot', 'Garden', 'Slipper', 'Bicycle', 'Kettle', 'Robin', 'Umbrella', 'Marmalade',
  'Button', 'Postcard', 'Ladder', 'Piano', 'Lantern', 'Cushion', 'Biscuit', 'Harbour',
  'Scarf', 'Orchard', 'Clock', 'Basket', 'Bridge', 'Candle', 'Pebble', 'Violin',
  'Apron', 'Lighthouse', 'Blanket', 'Magpie', 'Sandwich', 'Railway', 'Tulip', 'Penknife',
] as const;

export interface Card {
  key: number;
  word: string;
}

export const PAIRS_BY_LEVEL = [3, 4, 6, 8] as const;

export const dealPairs = (level: number, random: Random = Math.random): Card[] => {
  const words = shuffle(WORDS, random).slice(0, PAIRS_BY_LEVEL[level] ?? 3);
  return shuffle([...words, ...words], random).map((word, key) => ({ key, word }));
};

/** Turns are pairs of cards turned over. */
export const pairsResult = (pairs: number, turns: number): -1 | 0 | 1 => {
  if (turns <= pairs * 1.7) return 1;
  return turns > pairs * 3 ? -1 : 0;
};

export const RECALL_BY_LEVEL = [4, 5, 6, 8] as const;

export const dealRecall = (
  level: number,
  random: Random = Math.random,
): { learn: string[]; choices: string[] } => {
  const count = RECALL_BY_LEVEL[level] ?? 4;
  const picked = shuffle(WORDS, random).slice(0, count * 2);
  return { learn: picked.slice(0, count), choices: shuffle(picked, random) };
};

export const recallResult = (right: number, wrong: number, total: number): -1 | 0 | 1 => {
  const score = right - wrong;
  if (score >= total - 0.5) return 1;
  return score < total / 2 ? -1 : 0;
};

export interface Puzzle {
  shown: string[];
  answer: string;
  choices: string[];
}

const LISTS = [
  ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ['Spring', 'Summer', 'Autumn', 'Winter'],
] as const;

const pick = <T>(items: readonly T[], random: Random): T => items[Math.floor(random() * items.length)]!;

const fromList = (random: Random): Puzzle => {
  const list = pick(LISTS, random);
  const start = Math.floor(random() * list.length);
  const at = (i: number) => list[(start + i) % list.length]!;
  const answer = at(3);
  const others = list.filter((item) => item !== answer && item !== at(2));
  return { shown: [at(0), at(1), at(2)], answer, choices: shuffle([answer, ...shuffle(others, random).slice(0, 2)], random) };
};

const numbers = (steps: readonly number[], random: Random, down = false): Puzzle => {
  const step = pick(steps, random) * (down ? -1 : 1);
  const start = down ? 40 + Math.floor(random() * 20) : 1 + Math.floor(random() * 9);
  const at = (i: number) => String(start + step * i);
  const answer = at(4);
  const near = [...new Set([1, step, -1, step * 2].map((gap) => String(start + step * 4 + gap)))];
  return { shown: [at(0), at(1), at(2), at(3)], answer, choices: shuffle([answer, ...shuffle(near, random).slice(0, 2)], random) };
};

const pattern = (random: Random): Puzzle => {
  const [a, b, c] = shuffle(WORDS, random) as [string, string, string];
  const shapes: [string[], string][] = [
    [[a, b, a, b], a],
    [[a, a, b, a, a], b],
    [[a, b, c, a, b], c],
  ];
  const [shown, answer] = pick(shapes, random);
  return { shown, answer, choices: shuffle([a, b, c], random) };
};

export const dealNext = (level: number, random: Random = Math.random, count = 5): Puzzle[] => {
  const makers: ((r: Random) => Puzzle)[][] = [
    [fromList, (r) => numbers([1, 2], r)],
    [fromList, (r) => numbers([2, 5, 10], r), pattern],
    [(r) => numbers([3, 4], r), pattern, (r) => numbers([2, 5], r, true)],
    [(r) => numbers([3, 6, 7], r), (r) => numbers([3, 4], r, true), pattern],
  ];
  const mine = makers[level] ?? makers[0]!;
  return Array.from({ length: count }, (_, i) => mine[i % mine.length]!(random));
};

export const nextResult = (right: number, total: number): -1 | 0 | 1 => {
  if (right === total) return 1;
  return right < total / 2 ? -1 : 0;
};

export const GAME_RULES: Record<GameId, string> = {
  pairs: 'Turn over two cards at a time and find the ones that match.',
  recall: 'Read a few words, then pick them out of a longer list.',
  faces: 'See a photo and remember who it is.',
  next: 'Look at the pattern and choose what comes next.',
};
