import { useState } from 'react';
import { View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { AuditPageDto } from '@undo/shared';
import { errorMessage, get } from '../../lib/api';
import { Button, Field, Loading, Notice, Text } from '../../ui/components';
import { formatDateTime } from '../moderation';
import { radii, spacing, useColors } from '../../ui/theme';

export function AuditLog() {
  const c = useColors();
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const log = useInfiniteQuery({
    queryKey: ['admin', 'audit', q],
    queryFn: ({ pageParam }) =>
      get<AuditPageDto>(`/v1/admin/audit?limit=50${q ? `&q=${encodeURIComponent(q)}` : ''}${pageParam ? `&before=${pageParam}` : ''}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const entries = log.data?.pages.flatMap((p) => p.entries) ?? [];

  return (
    <View>
      <Text variant="displayS" style={{ marginBottom: spacing.xs }}>
        Audit log
      </Text>
      <Text variant="secondary" muted style={{ marginBottom: spacing.lg }}>
        Every security event and staff action, newest first. Nobody can edit or delete entries. Filter by an account or
        report ID, or by the start of an action such as “report.” or “staff.”.
      </Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field label="Filter" value={draft} onChangeText={setDraft} autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => setQ(draft.trim())} testID="audit-filter" />
        </View>
        <Button label={draft.trim() || !q ? 'Filter' : 'Clear'} kind="secondary" onPress={() => setQ(draft.trim())} style={{ marginTop: 22 }} />
      </View>
      {log.isLoading ? (
        <Loading />
      ) : log.error ? (
        <Notice tone="danger">{errorMessage(log.error)}</Notice>
      ) : !entries.length ? (
        <Text muted>No entries.</Text>
      ) : (
        <View style={{ borderRadius: radii.card, borderWidth: 1, borderColor: c.border, overflow: 'hidden' }} testID="audit-entries">
          {entries.map((e, i) => (
            <View
              key={e.id}
              style={{ padding: spacing.sm, paddingHorizontal: spacing.md, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, gap: 2 }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
                <Text variant="secondary" style={{ flex: 1 }}>
                  {e.action}
                </Text>
                <Text variant="caption" muted>
                  {formatDateTime(e.createdAt)}
                </Text>
              </View>
              <Text variant="caption" muted selectable>
                {e.actorEmail ?? (e.actorKind === 'system' ? 'System' : e.actorId ? `${e.actorKind} ${e.actorId}` : e.actorKind)}
                {e.targetKind ? ` → ${e.targetKind} ${e.targetId ?? ''}` : ''}
                {Object.keys(e.metadata ?? {}).length ? ` · ${JSON.stringify(e.metadata)}` : ''}
              </Text>
            </View>
          ))}
        </View>
      )}
      {log.hasNextPage ? (
        <Button
          label="Load older entries"
          kind="secondary"
          loading={log.isFetchingNextPage}
          onPress={() => void log.fetchNextPage()}
          style={{ marginTop: spacing.md }}
        />
      ) : null}
    </View>
  );
}
