import { View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import type { MatchDto } from '@undo/shared';
import { mediaUrl } from '../lib/config';
import { useMe } from '../lib/session';
import { Button, Text } from '../ui/components';
import { Sheet } from '../ui/Sheet';
import { radii, spacing, useColors } from '../ui/theme';

/** The "It's mutual" moment after your own like creates a match. */
export function MatchMoment({ match, onClose }: { match: MatchDto; onClose: () => void }) {
  const c = useColors();
  const me = useMe();
  const mine = me.photos.find((p) => p.status === 'approved') ?? me.photos[0];
  const theirs = match.other.photos[0];
  return (
    <Sheet visible onClose={onClose}>
      <View style={{ alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md }}>
        <View style={{ flexDirection: 'row' }}>
          {[mine?.thumbUrl, theirs?.thumbUrl].map((uri, i) => (
            <Image
              key={i}
              source={uri ? { uri: mediaUrl(uri) } : undefined}
              style={{
                width: 112,
                height: 112,
                borderRadius: 56,
                borderWidth: 4,
                borderColor: c.background,
                marginLeft: i === 1 ? -24 : 0,
                backgroundColor: c.surface,
              }}
              contentFit="cover"
            />
          ))}
        </View>
        <Text variant="displayM" accessibilityRole="header" style={{ textAlign: 'center' }}>
          It’s mutual
        </Text>
        <Text muted style={{ textAlign: 'center' }}>
          You and {match.other.displayName} like each other. Start with something you both love.
        </Text>
        <View style={{ alignSelf: 'stretch', gap: spacing.sm }}>
          <Button
            label={`Message ${match.other.displayName}`}
            icon="chat"
            onPress={() => {
              onClose();
              router.push(`/chat/${match.conversationId}`);
            }}
            testID="message-match"
          />
          <Button label="Keep discovering" kind="secondary" onPress={onClose} />
        </View>
        <View style={{ height: 4, width: 48, borderRadius: radii.pill, backgroundColor: c.accent }} />
      </View>
    </Sheet>
  );
}
