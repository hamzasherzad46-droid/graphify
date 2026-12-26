import type { TextSize } from '../state/types';

export const colour = {
  /** Behind everything. Cards sit on top of it in white. */
  page: '#F3F3F1',
  card: '#FFFFFF',
  /** Quieter buttons, and anything set back from a card. */
  soft: '#E5E5E1',
  softPressed: '#D6D6D1',
  /** Edges of boxes to type in and circles to tick need to stand out. */
  edge: '#6F7076',
  text: '#121316',
  quiet: '#48494F',
  main: '#121316',
  mainPressed: '#36383F',
  onMain: '#FFFFFF',
  /** The one colour that belongs to Everwell. Always with black words on it. */
  accent: '#FFD84A',
  accentPressed: '#F2C730',
  /** Only for Stop and warnings. */
  red: '#960A14',
  redPressed: '#74070F',
  redSoft: '#FBE3E1',
  shade: 'rgba(18, 19, 22, 0.55)',
} as const;

/** Google Sans Flex, drawn to be read easily on screens. */
export const font = {
  heading: 'GoogleSansFlex_600SemiBold',
  body: 'GoogleSansFlex_400Regular',
  strong: 'GoogleSansFlex_500Medium',
} as const;

export const MARGIN = 20;
/** Cards and photos. */
export const RADIUS = 28;
/** Smaller things, such as answers and boxes to type in. */
export const RADIUS_SMALL = 22;
/** Nothing to press is ever smaller than this. */
export const TOUCH = 56;
/** Keeps lines readable on a tablet. */
export const WIDTH = 640;

/** On top of the phone's own text size, which every word also follows. */
export const SCALE: Record<TextSize, number> = { standard: 1, large: 1.2, largest: 1.4 };

export const type = {
  time: { fontFamily: font.heading, size: 60, line: 1.02, colour: colour.text },
  title: { fontFamily: font.heading, size: 40, line: 1.1, colour: colour.text },
  h1: { fontFamily: font.heading, size: 34, line: 1.14, colour: colour.text },
  h2: { fontFamily: font.heading, size: 26, line: 1.2, colour: colour.text },
  h3: { fontFamily: font.heading, size: 22, line: 1.25, colour: colour.text },
  big: { fontFamily: font.body, size: 24, line: 1.4, colour: colour.text },
  body: { fontFamily: font.body, size: 20, line: 1.42, colour: colour.text },
  strong: { fontFamily: font.strong, size: 20, line: 1.35, colour: colour.text },
  tab: { fontFamily: font.strong, size: 18, line: 1.2, colour: colour.quiet },
  tabOn: { fontFamily: font.heading, size: 18, line: 1.2, colour: colour.text },
  meta: { fontFamily: font.body, size: 18, line: 1.4, colour: colour.quiet },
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
