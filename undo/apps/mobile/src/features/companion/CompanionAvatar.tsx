import { View } from 'react-native';
import { Icon } from '../../ui/icons';
import { useColors } from '../../ui/theme';

/** AI Best Friend's picture: a spark, never a face, so it isn't mistaken for a person. */
export function CompanionAvatar({ size }: { size: number }) {
  const c = useColors();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name="spark" size={Math.round(size * 0.5)} color={c.onPrimary} />
    </View>
  );
}
