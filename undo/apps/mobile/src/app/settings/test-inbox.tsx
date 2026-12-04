import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { DevInboxDto } from '@undo/shared';
import { errorMessage, get } from '../../lib/api';
import { useMe } from '../../lib/session';
import { Button, Header, Loading, Notice, Screen, Text } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { formatDateTime } from '../../features/moderation';
import { radii, spacing, useColors } from '../../ui/theme';

/** Development only: the emails UNDO would have sent to this member, while email isn't connected. */
export default function TestInbox() {
  const c = useColors();
  const me = useMe();
  const inbox = useQuery({
    queryKey: ['dev-inbox'],
    queryFn: () => get<DevInboxDto>('/v1/dev/inbox'),
    refetchOnMount: 'always',
  });

  return (
    <Screen>
      <Header title="Test inbox" onBack={() => goBack()} />
      <Text muted style={{ marginBottom: spacing.lg }}>
        Email isn’t connected on this test server. These are the emails UNDO would have sent to {me.user.email}, newest
        first. They are kept until the server restarts.
      </Text>
      {inbox.isPending ? (
        <Loading />
      ) : inbox.error ? (
        <Notice tone="danger">{errorMessage(inbox.error)}</Notice>
      ) : inbox.data.messages.length === 0 ? (
        <Text muted>Nothing yet.</Text>
      ) : (
        <View style={{ gap: spacing.md }}>
          {inbox.data.messages.map((m) => (
            <View key={`${m.sentAt}-${m.subject}`} style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, gap: spacing.xs }}>
              <Text variant="caption" muted>
                {formatDateTime(m.sentAt)}
              </Text>
              <Text variant="title" selectable>
                {m.subject}
              </Text>
              <Text variant="secondary" selectable>
                {m.text}
              </Text>
            </View>
          ))}
        </View>
      )}
      <Button label="Refresh" kind="ghost" onPress={() => void inbox.refetch()} style={{ marginTop: spacing.lg }} />
    </Screen>
  );
}
