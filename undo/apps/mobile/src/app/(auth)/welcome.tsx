import { View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '../../lib/session';
import { Button, Notice, Screen, Text } from '../../ui/components';
import { Wordmark } from '../../ui/icons';
import { spacing, useColors } from '../../ui/theme';

export default function Welcome() {
  const c = useColors();
  const { signedOutNotice } = useSession();
  return (
    <Screen
      footer={
        <View style={{ gap: spacing.sm }}>
          <Button label="Create an account" onPress={() => router.push('/sign-up')} testID="create-account" />
          <Button label="I already have an account" kind="secondary" onPress={() => router.push('/sign-in')} />
          <Text variant="caption" muted style={{ textAlign: 'center', marginTop: spacing.xs }}>
            UNDO is for adults aged 18 and over.
          </Text>
        </View>
      }
    >
      {signedOutNotice ? (
        <View testID="signed-out-notice">
          <Notice tone="danger">{signedOutNotice}</Notice>
        </View>
      ) : null}
      <View style={{ flex: 1, justifyContent: 'center', gap: spacing.xl }}>
        <Wordmark height={44} color={c.text} />
        <Text variant="displayL" accessibilityRole="header">
          Meet{'\n'}Differently.
        </Text>
        <Text muted>
          Find people who share what you love, for dating, for friendship, or both. You always see why someone is
          shown to you, and nobody can pay to jump the queue.
        </Text>
      </View>
    </Screen>
  );
}
