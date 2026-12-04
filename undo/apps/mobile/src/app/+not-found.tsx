import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Screen, Text } from '../ui/components';
import { Symbol } from '../ui/icons';
import { spacing, useColors } from '../ui/theme';

export default function NotFound() {
  const c = useColors();
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: spacing.md }}>
        <Symbol size={48} color={c.text} />
        <Text variant="displayM" accessibilityRole="header">
          This page doesn’t exist
        </Text>
        <Text muted>The link may be old, or the conversation or profile may no longer be available.</Text>
        <Button label="Go to UNDO" onPress={() => router.replace('/')} style={{ marginTop: spacing.md }} />
      </View>
    </Screen>
  );
}
