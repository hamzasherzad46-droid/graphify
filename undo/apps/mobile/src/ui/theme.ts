import { useColorScheme } from 'react-native';
import { fonts, palette, radii, spacing, themes, typeScale, type ThemeColors } from '@undo/shared';

export { fonts, palette, radii, spacing, typeScale };

export function useColors(): ThemeColors & { scheme: 'light' | 'dark' } {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { ...themes[scheme], scheme };
}
