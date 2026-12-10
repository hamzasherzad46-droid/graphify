import { View } from 'react-native';
import { Image } from 'expo-image';
import { mediaUrl } from '../../lib/config';
import { Icon } from '../../ui/icons';
import { useColors } from '../../ui/theme';

/**
 * A round photo, or a placeholder: an "eye closed" mark when the photo is hidden for a blind
 * date, otherwise a plain circle.
 */
export function Avatar({ uri, size = 48, hidden = false, ring = false }: { uri?: string | null; size?: number; hidden?: boolean; ring?: boolean }) {
  const c = useColors();
  const style = {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: c.surface,
    borderWidth: ring ? 2 : 0,
    borderColor: c.accent,
  };
  if (uri && !hidden) return <Image source={{ uri: mediaUrl(uri) }} style={style} contentFit="cover" accessibilityIgnoresInvertColors />;
  return (
    <View style={[style, { alignItems: 'center', justifyContent: 'center' }]}>
      {hidden ? <Icon name="eyeOff" size={Math.round(size * 0.45)} color={c.textSecondary} /> : null}
    </View>
  );
}
