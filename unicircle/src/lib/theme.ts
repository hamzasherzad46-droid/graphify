import { Platform, TextStyle } from 'react-native';

/**
 * UniCircle design tokens.
 * Off-white canvas, deep navy ink, soft lavender surfaces and a subtle electric-blue accent.
 */
export const colors = {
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
  textFaint: '#9CA1B8',
  border: '#E8E6EF',
  success: '#2E9E78',
  successSoft: '#E2F4EC',
  warning: '#D9892B',
  warningSoft: '#FBF0E1',
  danger: '#D9485F',
  dangerSoft: '#FBE7EA',
  white: '#FFFFFF',
};

/** Module palette: harmonised with the brand, distinct enough to scan a timetable. */
export const moduleColors = ['#3D5BFF', '#7B6CF6', '#1FA38A', '#E07A5F', '#D4A72C', '#C2569B', '#2B8FD6', '#5E6A8F'];

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 };
export const space = { xs: 4, sm: 8, md: 14, lg: 20, xl: 24, xxl: 44, xxxl: 56 };

const family = Platform.select({ ios: 'System', android: 'sans-serif', default: 'Inter, -apple-system, "SF Pro Display", "Segoe UI", Roboto, sans-serif' });

export const type: Record<string, TextStyle> = {
  display: { fontFamily: family, fontSize: 30, fontWeight: '700', letterSpacing: -0.8, color: colors.text },
  title: { fontFamily: family, fontSize: 24, fontWeight: '700', letterSpacing: -0.5, color: colors.text },
  heading: { fontFamily: family, fontSize: 18, fontWeight: '700', letterSpacing: -0.2, color: colors.text },
  subheading: { fontFamily: family, fontSize: 16, fontWeight: '600', letterSpacing: -0.2, color: colors.text },
  body: { fontFamily: family, fontSize: 15, fontWeight: '400', lineHeight: 23, color: colors.text },
  bodyStrong: { fontFamily: family, fontSize: 15, fontWeight: '600', lineHeight: 22, color: colors.text },
  caption: { fontFamily: family, fontSize: 13, fontWeight: '400', lineHeight: 18, color: colors.textMuted },
  micro: { fontFamily: family, fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: colors.textFaint },
};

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
