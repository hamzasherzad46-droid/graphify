import type { TextSize } from '../state/types';

export const colour = {
  page: '#F7F1E4',
  bar: '#F1E9D8',
  rule: '#D8CCB4',
  /** Edges of things you can press or type in need to stand out more than a rule. */
  edge: '#6B6A5C',
  text: '#23271F',
  soft: '#4A4F43',
  tab: '#3B4036',
  green: '#1E4434',
  greenPressed: '#16352A',
  onGreen: '#FBF7EE',
  chosen: '#DCE5D6',
  /** Only for Stop and warnings. */
  red: '#8A2D1C',
  redPressed: '#6E2215',
  shade: 'rgba(35, 39, 31, 0.55)',
} as const;

export const font = {
  heading: 'LibreCaslonText_400Regular',
  body: 'SourceSans3_400Regular',
  strong: 'SourceSans3_600SemiBold',
} as const;

export const MARGIN = 24;
export const RADIUS = 6;
/** Nothing to press is ever smaller than this. */
export const TOUCH = 56;
/** Keeps lines readable on a tablet. */
export const WIDTH = 640;

/** On top of the phone's own text size, which every word also follows. */
export const SCALE: Record<TextSize, number> = { standard: 1, large: 1.2, largest: 1.4 };

export const type = {
  h1: { fontFamily: font.heading, size: 28, line: 1.25, colour: colour.text },
  h2: { fontFamily: font.heading, size: 22, line: 1.3, colour: colour.text },
  h3: { fontFamily: font.heading, size: 21, line: 1.3, colour: colour.green },
  big: { fontFamily: font.body, size: 22, line: 1.4, colour: colour.text },
  body: { fontFamily: font.body, size: 20, line: 1.4, colour: colour.text },
  strong: { fontFamily: font.strong, size: 20, line: 1.4, colour: colour.text },
  tab: { fontFamily: font.body, size: 19, line: 1.3, colour: colour.tab },
  tabOn: { fontFamily: font.strong, size: 19, line: 1.3, colour: colour.green },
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
