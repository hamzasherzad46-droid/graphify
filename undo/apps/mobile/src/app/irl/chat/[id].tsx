import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { GroupMessageDto, GroupMessagesPageDto, GroupPlanDto } from '@undo/shared';
import { errorMessage, get, post } from '../../../lib/api';
import { addGroupMessage, keys } from '../../../lib/cache';
import { useMe } from '../../../lib/session';
import { Button, IconButton, Loading, Notice, Text } from '../../../ui/components';
import { goBack } from '../../../features/navigation';
import { formatWhen } from '../../../features/planner/format';
import { fonts, radii, spacing, typeScale, useColors } from '../../../ui/theme';

export default function GroupChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const me = useMe();
  const qc = useQueryClient();
  const focused = useIsFocused();
  const plan = useQuery({ queryKey: keys.groupPlan(id), queryFn: () => get<GroupPlanDto>(`/v1/irl/plans/${id}`) });
  const messages = useInfiniteQuery({
    queryKey: keys.groupMessages(id),
    queryFn: ({ pageParam }) => get<GroupMessagesPageDto>(`/v1/irl/plans/${id}/messages?limit=50${pageParam ? `&before=${pageParam}` : ''}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.messages[0]?.id : undefined),
  });
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastRead = useRef('0');

  // Newest first, for an inverted list.
  const list = useMemo(() => (messages.data?.pages ?? []).flatMap((p) => [...p.messages].reverse()), [messages.data]);
  const newest = list[0];

  useEffect(() => {
    if (!focused || !newest || Number(newest.id) <= Number(lastRead.current)) return;
    lastRead.current = newest.id;
    void post(`/v1/irl/plans/${id}/read`)
      .then(() => qc.invalidateQueries({ queryKey: keys.groupPlans }))
      .catch(() => undefined);
  }, [focused, newest, id, qc]);

  async function send() {
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    try {
      const saved = await post<GroupMessageDto>(`/v1/irl/plans/${id}/messages`, { body });
      addGroupMessage(qc, saved);
      setDraft('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  const p = plan.data;
  const closed = !!p && (p.cancelled || new Date(p.startsAt).getTime() + 72 * 3_600_000 < Date.now());
  const outside = !!p && p.myStatus !== 'host' && p.myStatus !== 'approved';

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border }}>
            <IconButton icon="back" label="Back" tone="plain" onPress={() => goBack('/irl')} />
            <View style={{ flex: 1 }}>
              <Text variant="title" numberOfLines={1}>
                {p?.title ?? ' '}
              </Text>
              <Text variant="caption" muted numberOfLines={1}>
                {p ? `${formatWhen(p.startsAt)} · ${p.going} going` : ' '}
              </Text>
            </View>
            {p ? <IconButton icon="info" label="Plan details" tone="plain" onPress={() => router.push({ pathname: '/irl/plan/[id]', params: { id } })} /> : null}
          </View>

          {outside ? (
            <View style={{ padding: spacing.xl, gap: spacing.md }}>
              <Notice>This chat is for the host and the people they approved.</Notice>
              <Button label="Back" onPress={() => goBack('/irl')} />
            </View>
          ) : messages.isLoading ? (
            <Loading />
          ) : messages.error ? (
            <View style={{ padding: spacing.xl }}>
              <Notice tone="danger">{errorMessage(messages.error)}</Notice>
            </View>
          ) : (
            <FlatList
              inverted
              data={list}
              keyExtractor={(m) => m.id}
              onEndReached={() => {
                if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage();
              }}
              onEndReachedThreshold={0.3}
              contentContainerStyle={{ padding: spacing.md, gap: spacing.xs }}
              ListEmptyComponent={
                <Text muted style={{ textAlign: 'center', padding: spacing.xl }}>
                  Say hello to the group. Keep personal details private until you trust people.
                </Text>
              }
              renderItem={({ item, index }) => {
                const mine = item.senderId === me.user.id;
                const older = list[index + 1];
                const showName = !mine && older?.senderId !== item.senderId;
                return (
                  <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', gap: 2 }}>
                    {showName ? (
                      <Text variant="caption" muted>
                        {item.senderName}
                      </Text>
                    ) : null}
                    <View style={{ backgroundColor: mine ? c.primary : c.surface, borderRadius: radii.card, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>
                      <Text color={mine ? c.onPrimary : c.text} selectable>
                        {item.body}
                      </Text>
                    </View>
                    {item.hasLink && !mine ? (
                      <Text variant="caption" color={c.warning}>
                        Contains a link. Only open links from people you trust.
                      </Text>
                    ) : null}
                  </View>
                );
              }}
            />
          )}

          {error ? (
            <View style={{ paddingHorizontal: spacing.sm }}>
              <Notice tone="danger">{error}</Notice>
            </View>
          ) : null}
          {outside ? null : closed ? (
            <View style={{ padding: spacing.md, borderTopWidth: 1, borderTopColor: c.border }}>
              <Text variant="secondary" muted>
                {p?.cancelled ? 'The plan was cancelled, so its chat is closed.' : 'This chat has closed.'}
              </Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs, padding: spacing.sm, borderTopWidth: 1, borderTopColor: c.border }}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Message the group"
                placeholderTextColor={c.textSecondary}
                accessibilityLabel="Message the group"
                multiline
                maxLength={1000}
                testID="group-composer"
                onKeyPress={(e) => {
                  const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                  if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) {
                    (e as unknown as { preventDefault: () => void }).preventDefault();
                    void send();
                  }
                }}
                style={{
                  flex: 1,
                  minHeight: 44,
                  maxHeight: 140,
                  borderRadius: radii.input,
                  backgroundColor: c.surface,
                  borderWidth: 1,
                  borderColor: c.border,
                  paddingHorizontal: spacing.md,
                  paddingTop: 11,
                  paddingBottom: 11,
                  color: c.text,
                  fontFamily: fonts.text,
                  fontSize: typeScale.body,
                }}
              />
              <IconButton icon="send" label="Send" tone="primary" disabled={sending || !draft.trim()} onPress={() => void send()} testID="group-send" />
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
