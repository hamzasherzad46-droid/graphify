import Svg, { Path } from 'react-native-svg';
import { View } from 'react-native';
import { type IconName, ICONS } from './icons';
import { colour } from './theme';

/** Screen readers skip it, because the words beside it already say what it means. */
export const Icon = ({ name, size = 24, ink = colour.text }: { name: IconName; size?: number; ink?: string }) => (
  <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
    <Svg width={size} height={size} viewBox="0 0 256 256">
      <Path d={ICONS[name]} fill={ink} />
    </Svg>
  </View>
);
