import { fonts, palette, radii, spacing, themes, typeScale, type ThemeColors } from '@undo/shared';
import { useAppearance } from './appearance';

export { fonts, palette, radii, spacing, typeScale };

export function useColors(): ThemeColors & { scheme: 'light' | 'dark' } {
  const { scheme } = useAppearance();
  return { ...themes[scheme], scheme };
}
