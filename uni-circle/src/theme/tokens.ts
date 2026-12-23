/**
 * Design tokens: the single source for colours, spacing and type.
 * One accent colour. Module colours are only used in the timetable.
 */

export type ColorScheme = 'light' | 'dark';

export interface Palette {
  background: string;
  surface: string;      // cards, inputs
  surfaceAlt: string;   // pressed / selected rows
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;   // text drawn on top of the accent colour
  danger: string;
}

const accent = '#4F5BD5';

export const palettes: Record<ColorScheme, Palette> = {
  light: {
    background: '#FAFAF9',
    surface: '#FFFFFF',
    surfaceAlt: '#F1F1EF',
    border: '#E4E4E1',
    text: '#18181B',
    textMuted: '#6B6B70',
    accent,
    accentText: '#FFFFFF',
    danger: '#C2410C',
  },
  dark: {
    background: '#0F0F11',
    surface: '#18181B',
    surfaceAlt: '#232327',
    border: '#2C2C31',
    text: '#F4F4F5',
    textMuted: '#A1A1AA',
    accent: '#7C86F0',
    accentText: '#0F0F11',
    danger: '#FB923C',
  },
};

/** Students pick one of these per module (stored in enrolments.colour). */
export const moduleColours = [
  '#6E7BF2', '#E0795B', '#3FA37C', '#C9A227',
  '#B565C9', '#3C9FD6', '#D45D8C', '#7A8B99',
] as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radius = { sm: 8, md: 12, lg: 16 } as const;

/** Apple's minimum comfortable tap target is 44pt; we go a bit bigger. */
export const minTapTarget = 48;

export const type = {
  hero:    { fontSize: 64, lineHeight: 72, fontWeight: '700' }, // the one big number on the money screen
  number:  { fontSize: 40, lineHeight: 46, fontWeight: '700' },
  title:   { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  body:    { fontSize: 16, lineHeight: 23, fontWeight: '400' },
  label:   { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
} as const;

export type TypeVariant = keyof typeof type;
