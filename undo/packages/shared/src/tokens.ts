// UNDO design tokens. See brand/README.md for usage rules.

export const palette = {
  ink: '#121216',
  inkRaised: '#1C1C22',
  inkLine: '#2C2C34',
  paper: '#F6F3EE',
  paperRaised: '#FFFFFF',
  line: '#E4DFD6',
  cobalt: '#3A3DFF',
  cobaltLight: '#9A9DFF',
  cobaltWash: '#E7E8FF',
  flare: '#FF5A3C',
  flareWash: '#FFE6DF',
  lime: '#D4F25C',
  graphite: '#5C5C66',
  mist: '#A3A3AD',
  success: '#1E7F4F',
  warning: '#9A5200',
  danger: '#C8321E',
  successOnInk: '#5FD39A',
  warningOnInk: '#F5B04C',
  dangerOnInk: '#FF8A73',
  white: '#FFFFFF',
} as const;

export type ColorScheme = 'light' | 'dark';

export interface ThemeColors {
  background: string;
  surface: string;
  border: string;
  text: string;
  textSecondary: string;
  primary: string;
  onPrimary: string;
  primaryText: string;
  accent: string;
  onAccent: string;
  highlight: string;
  onHighlight: string;
  success: string;
  warning: string;
  danger: string;
}

export const themes: Record<ColorScheme, ThemeColors> = {
  light: {
    background: palette.paper,
    surface: palette.paperRaised,
    border: palette.line,
    text: palette.ink,
    textSecondary: palette.graphite,
    primary: palette.cobalt,
    onPrimary: palette.white,
    primaryText: palette.cobalt,
    accent: palette.flare,
    onAccent: palette.ink,
    highlight: palette.lime,
    onHighlight: palette.ink,
    success: palette.success,
    warning: palette.warning,
    danger: palette.danger,
  },
  dark: {
    background: palette.ink,
    surface: palette.inkRaised,
    border: palette.inkLine,
    text: palette.paper,
    textSecondary: palette.mist,
    primary: palette.cobalt,
    onPrimary: palette.white,
    primaryText: palette.cobaltLight,
    accent: palette.flare,
    onAccent: palette.ink,
    highlight: palette.lime,
    onHighlight: palette.ink,
    success: palette.successOnInk,
    warning: palette.warningOnInk,
    danger: palette.dangerOnInk,
  },
};

export const spacing = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radii = { card: 14, input: 14, sheet: 28, pill: 999 } as const;

export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displayBold: 'BricolageGrotesque_700Bold',
  text: 'Inter_400Regular',
  textMedium: 'Inter_500Medium',
  textSemibold: 'Inter_600SemiBold',
  textBold: 'Inter_700Bold',
} as const;

export const typeScale = {
  displayL: 34,
  displayM: 28,
  displayS: 22,
  body: 17,
  secondary: 15,
  caption: 13,
  overline: 11,
} as const;

export const motion = { fast: 180, standard: 240 } as const;

/** WCAG 2.x relative luminance of a #RRGGBB colour. */
export function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m || !m[1]) throw new Error(`Expected #RRGGBB, got ${hex}`);
  const n = parseInt(m[1], 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const [r, g, b] = channels as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
