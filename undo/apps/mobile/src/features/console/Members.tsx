import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { AdminUserSummaryDto } from '@undo/shared';
import { errorMessage, get } from '../../lib/api';
import { Button, Field, Loading, Notice, Text } from '../../ui/components';
import { formatDateTime, STATUS_LABELS } from '../moderation';
import { radii, spacing, useColors } from '../../ui/theme';

export function Members() {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const results = useQuery({
    queryKey: ['admin', 'users', query],
    queryFn: () => get<AdminUserSummaryDto[]>(`/v1/admin/users?q=${encodeURIComponent(query)}`),
    enabled: query.length >= 2,
  });

  return (
    <View>
      <Text variant="displayS" style={{ marginBottom: spacing.xs }}>
        Members
      </Text>
      <Text variant="secondary" muted style={{ marginBottom: spacing.lg }}>
        Find an account by name, the start of its email address, or its account ID. Messages are never shown here: staff
        see messages only in the evidence copied into a report.
      </Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field
            label="Search"
            value={draft}
            onChangeText={setDraft}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => setQuery(draft.trim())}
            testID="member-search"
          />
        </View>
        <Button label="Search" onPress={() => setQuery(draft.trim())} disabled={draft.trim().length < 2} style={{ marginTop: 22 }} testID="member-search-go" />
      </View>
      {!query ? null : results.isLoading ? (
        <Loading />
      ) : results.error ? (
        <Notice tone="danger">{errorMessage(results.error)}</Notice>
      ) : !results.data?.length ? (
        <Text muted>No accounts match “{query}”.</Text>
      ) : (
        results.data.map((u) => <MemberRow key={u.userId} user={u} />)
      )}
    </View>
  );
}

function MemberRow({ user }: { user: AdminUserSummaryDto }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${user.displayName ?? 'No profile'}, ${user.email}, ${STATUS_LABELS[user.status]}`}
      onPress={() => router.push(`/moderation/user/${user.userId}`)}
      testID="member-result"
      style={({ pressed }) => ({
        padding: spacing.md,
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surface,
        marginBottom: spacing.sm,
        opacity: pressed ? 0.8 : 1,
        gap: 2,
      })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
        <Text variant="title" numberOfLines={1} style={{ flex: 1 }}>
          {user.displayName ?? 'No profile yet'}
        </Text>
        <Text variant="caption" color={user.status === 'active' ? c.textSecondary : c.danger}>
          {STATUS_LABELS[user.status]}
          {user.staffRole ? ` · ${user.staffRole}` : ''}
        </Text>
      </View>
      <Text variant="secondary" muted numberOfLines={1}>
        {user.email} · joined {formatDateTime(user.createdAt)}
      </Text>
    </Pressable>
  );
}
