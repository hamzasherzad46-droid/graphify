import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage, post } from '../lib/api';
import { keys } from '../lib/cache';
import { hidePerson } from '../lib/hidden-people';
import { Button } from '../ui/components';
import { ConfirmSheet } from '../ui/Sheet';
import { spacing } from '../ui/theme';

/**
 * Report and Block, shown under every profile card (Discover, the Wheel, Mutuals and Likes).
 * Blocking takes them off every screen at once; chat has its own menu with Unmatch as well.
 */
export function SafetyActions({
  person,
  style,
}: {
  person: { userId: string; displayName: string };
  style?: StyleProp<ViewStyle>;
}) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function block() {
    setBusy(true);
    setError(null);
    try {
      await post('/v1/blocks', { userId: person.userId });
      setConfirming(false);
      hidePerson(person.userId);
      for (const key of [keys.blocks, keys.conversations, keys.likes, keys.mutuals, keys.connections]) {
        void qc.invalidateQueries({ queryKey: key });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }, style]}>
      <Button
        label={`Report ${person.displayName}`}
        kind="ghost"
        icon="flag"
        onPress={() =>
          router.push({ pathname: '/report', params: { userId: person.userId, name: person.displayName, context: 'profile' } })
        }
        testID="card-report"
      />
      <Button label={`Block ${person.displayName}`} kind="ghost" icon="close" onPress={() => setConfirming(true)} testID="card-block" />
      <ConfirmSheet
        visible={confirming}
        title={`Block ${person.displayName}?`}
        message={
          (error ? `${error}\n\n` : '') +
          'Neither of you will see the other again anywhere on UNDO, and any match or chat between you ends. They aren’t told that you blocked them. You can unblock from Profile, Blocked people. To tell us about something they did, use Report instead.'
        }
        confirmLabel="Block"
        danger
        busy={busy}
        onCancel={() => {
          setConfirming(false);
          setError(null);
        }}
        onConfirm={() => void block()}
      />
    </View>
  );
}
