import { Platform, TextStyle } from 'react-native';

/**
 * UniCircle design tokens.
 * Off-white canvas, deep navy ink, soft lavender surfaces and a subtle electric-blue accent.
 */
const light = {
  bg: '#F7F6F2', // off-white canvas
  surface: '#FFFFFF',
  surfaceAlt: '#F1EFF8',
  navy: '#0E1A3A', // primary ink + hero surfaces
  navySoft: '#1C2B57',
  lavender: '#C9C2F2',
  lavenderSoft: '#ECE9FB',
  lavenderInk: '#5B4FB3',
  blue: '#3D5BFF', // electric blue accent, used sparingly
  blueSoft: '#E6EBFF',
  text: '#0E1A3A',
  textMuted: '#6A7191',
  textFaint: '#858BA5',
  border: '#E8E6EF',
  success: '#2E9E78',
  successSoft: '#E2F4EC',
  warning: '#D9892B',
  warningSoft: '#FBF0E1',
  danger: '#D9485F',
  dangerSoft: '#FBE7EA',
  white: '#FFFFFF',
};

const dark: typeof light = {
  bg: '#0B0F1C',
  surface: '#141A2C',
  surfaceAlt: '#1C2338',
  navy: '#26336B', // hero cards and active states: a lifted indigo on the dark canvas
  navySoft: '#2E3C7A',
  lavender: '#C9C2F2',
  lavenderSoft: '#231F3D',
  lavenderInk: '#B4A9FF',
  blue: '#5B76FF',
  blueSoft: '#18214A',
  text: '#ECEEF7',
  textMuted: '#9CA3C0',
  textFaint: '#7F87A9',
  border: '#242B43',
  success: '#45C095',
  successSoft: '#12302A',
  warning: '#EAA24B',
  warningSoft: '#33260F',
  danger: '#F06A7E',
  dangerSoft: '#3A1820',
  white: '#FFFFFF',
};

export type ThemeMode = 'light' | 'dark';

/**
 * Live palette. Screens read `colors.*` at render time, so swapping the values in place and
 * re-rendering the tree switches the whole app between light and dark.
 * `ink` is the main text/icon colour; `navy` stays a surface colour in both modes.
 */
export const colors = { ...light, ink: light.text };
export let mode: ThemeMode = 'light';


/** Module palette: harmonised with the brand, distinct enough to scan a timetable. */
export const moduleColors = ['#3D5BFF', '#7B6CF6', '#1FA38A', '#E07A5F', '#D4A72C', '#C2569B', '#2B8FD6', '#5E6A8F'];

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 };
export const space = { xs: 4, sm: 10, md: 16, lg: 22, xl: 24, xxl: 52, xxxl: 64 };

const family = Platform.select({ ios: 'System', android: 'sans-serif', default: 'Inter, -apple-system, "SF Pro Display", "Segoe UI", Roboto, sans-serif' });

/**
 * UniCircle's voice: an editorial serif (Instrument Serif) for screen titles, hero lines and big
 * numbers, with the system font for everything you read and tap. Loaded in the root layout; until
 * it arrives, or if it can't load, the system serif stands in.
 */
export const SERIF = 'InstrumentSerif_400Regular';
export const serif = Platform.select({ web: `${SERIF}, Georgia, serif`, default: SERIF }) as string;

export const type: Record<string, TextStyle> = {
  display: { fontFamily: serif, fontSize: 40, lineHeight: 44, fontWeight: '400', letterSpacing: -0.4, color: colors.text },
  title: { fontFamily: serif, fontSize: 32, lineHeight: 36, fontWeight: '400', letterSpacing: -0.3, color: colors.text },
  heading: { fontFamily: family, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, color: colors.text },
  subheading: { fontFamily: family, fontSize: 17, fontWeight: '600', letterSpacing: -0.2, color: colors.text },
  body: { fontFamily: family, fontSize: 16, fontWeight: '400', lineHeight: 24, color: colors.text },
  bodyStrong: { fontFamily: family, fontSize: 16, fontWeight: '600', lineHeight: 23, color: colors.text },
  caption: { fontFamily: family, fontSize: 15, fontWeight: '400', lineHeight: 21, color: colors.textMuted },
  micro: { fontFamily: family, fontSize: 13, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase', color: colors.textFaint },
};

export function applyTheme(next: ThemeMode) {
  if (next === mode) return;
  mode = next;
  const p = next === 'dark' ? dark : light;
  Object.assign(colors, p, { ink: p.text });
  const t = type as Record<string, { color?: string }>;
  for (const k of ['display', 'title', 'heading', 'subheading', 'body', 'bodyStrong']) t[k].color = p.text;
  t.caption.color = p.textMuted;
  t.micro.color = p.textFaint;
}

export const shadow = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(14,26,58,0.03), 0 4px 16px rgba(14,26,58,0.04)' } as object,
  default: {
    shadowColor: '#0E1A3A',
    shadowOpacity: 0.04,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
});
