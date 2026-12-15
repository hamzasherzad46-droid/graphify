import { Text, View } from 'react-native';
import { Row } from './ui';
import { socialAvailable, useSocialStatus } from '@/lib/social';
import { colors, space, type } from '@/lib/theme';

/** A small "Connecting…" line while the live connection is coming up. */
export function ConnectionHint({ style }: { style?: object }) {
  const status = useSocialStatus();
  if (!socialAvailable || status === 'online') return null;
  return (
    <Row gap={8} style={[{ justifyContent: 'center', paddingVertical: space.sm }, style]}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.warning }} />
      <Text style={type.caption}>Connecting… messages will send as soon as you’re connected</Text>
    </Row>
  );
}

