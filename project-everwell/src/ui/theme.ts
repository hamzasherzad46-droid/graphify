import type { TextSize } from '../state/types';

export const colour = {
  page: '#FFFFFF',
  bar: '#F2F2F0',
  rule: '#DCDCD8',
  /** Edges of things you can press or type in need to stand out more than a rule. */
  edge: '#6C6D73',
  text: '#14151A',
  soft: '#4B4D55',
  tab: '#33353C',
  main: '#0B3BBF',
  mainPressed: '#082C91',
  onMain: '#FFFFFF',
  chosen: '#E4EBFF',
  /** Only for Stop and warnings. */
  red: '#AB1118',
  redPressed: '#860B11',
  shade: 'rgba(20, 21, 26, 0.6)',
} as const;

/** Each tab has a colour of its own, so people can tell where they are at a glance. The name is always there too. */
export const FIELD = {
  Today: { paper: '#FFCB2E', ink: '#14151A' },
  Move: { paper: '#6FD694', ink: '#14151A' },
  Memory: { paper: '#FF9F80', ink: '#14151A' },
  Scams: { paper: '#14151A', ink: '#FFFFFF' },
  Tech: { paper: '#8CCBFF', ink: '#14151A' },
} as const;

/** Atkinson Hyperlegible was drawn by the Braille Institute for people with low vision. */
export const font = {
  heading: 'AtkinsonHyperlegibleNext_800ExtraBold',
  body: 'AtkinsonHyperlegibleNext_400Regular',
  strong: 'AtkinsonHyperlegibleNext_600SemiBold',
} as const;

export const MARGIN = 24;
export const RADIUS = 14;
/** Nothing to press is ever smaller than this. */
export const TOUCH = 56;
/** Keeps lines readable on a tablet. */
export const WIDTH = 640;

/** On top of the phone's own text size, which every word also follows. */
export const SCALE: Record<TextSize, number> = { standard: 1, large: 1.2, largest: 1.4 };

export const type = {
  title: { fontFamily: font.heading, size: 40, line: 1.05, colour: colour.text },
  h1: { fontFamily: font.heading, size: 32, line: 1.12, colour: colour.text },
  h2: { fontFamily: font.heading, size: 25, line: 1.2, colour: colour.text },
  h3: { fontFamily: font.heading, size: 21, line: 1.25, colour: colour.text },
  big: { fontFamily: font.body, size: 23, line: 1.4, colour: colour.text },
  body: { fontFamily: font.body, size: 20, line: 1.4, colour: colour.text },
  strong: { fontFamily: font.strong, size: 20, line: 1.4, colour: colour.text },
  tab: { fontFamily: font.strong, size: 18, line: 1.2, colour: colour.tab },
  tabOn: { fontFamily: font.heading, size: 18, line: 1.2, colour: colour.text },
  meta: { fontFamily: font.body, size: 18, line: 1.4, colour: colour.soft },
} as const;

export type TypeKind = keyof typeof type;

/** WCAG contrast ratio between two hex colours. */
export const contrast = (one: string, two: string): number => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const value = parseInt(hex.slice(at, at + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [light(one), light(two)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};
