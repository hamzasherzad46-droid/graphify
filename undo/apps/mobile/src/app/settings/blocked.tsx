import { useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { BlockedUserDto } from '@undo/shared';
import { del, errorMessage, get } from '../../lib/api';
import { keys } from '../../lib/cache';
import { Button, Header, Loading, Notice, Screen, Text } from '../../ui/components';
import { ConfirmSheet } from '../../ui/Sheet';
import { goBack } from '../../features/navigation';
import { spacing, useColors } from '../../ui/theme';

export default function Blocked() {
  const c = useColors();
  const qc = useQueryClient();
  const blocks = useQuery({ queryKey: keys.blocks, queryFn: () => get<BlockedUserDto[]>('/v1/blocks') });
  const [target, setTarget] = useState<BlockedUserDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function unblock() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await del(`/v1/blocks/${target.userId}`);
      await qc.invalidateQueries({ queryKey: keys.blocks });
      void qc.invalidateQueries({ queryKey: ['discovery'] });
      setTarget(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Blocked people" onBack={() => goBack()} />
      <Text muted style={{ marginBottom: spacing.lg }}>
        People you block can’t see you or contact you, and they aren’t told. Unblocking doesn’t bring back a match or its
        messages.
      </Text>
      {blocks.isLoading ? (
        <Loading />
      ) : blocks.error ? (
        <Notice tone="danger">{errorMessage(blocks.error)}</Notice>
      ) : blocks.data?.length ? (
        blocks.data.map((b) => (
          <View
            key={b.userId}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.border }}
          >
            <View style={{ flex: 1 }}>
              <Text variant="title">{b.displayName ?? 'Deleted account'}</Text>
              <Text variant="caption" muted>
                Blocked {new Date(b.blockedAt).toLocaleDateString()}
              </Text>
            </View>
            <Button label="Unblock" kind="secondary" onPress={() => setTarget(b)} />
          </View>
        ))
      ) : (
        <Text muted>You haven’t blocked anyone.</Text>
      )}
      <ConfirmSheet
        visible={target !== null}
        title={`Unblock ${target?.displayName ?? 'this person'}?`}
        message={(error ? `${error}\n\n` : '') + 'You may see each other in discovery again if you both match each other’s preferences.'}
        confirmLabel="Unblock"
        busy={busy}
        onCancel={() => {
          setTarget(null);
          setError(null);
        }}
        onConfirm={unblock}
      />
    </Screen>
  );
}
