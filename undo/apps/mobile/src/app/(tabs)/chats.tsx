import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { CompanionStateDto, ConversationSummaryDto, IntrosDto } from '@undo/shared';
import { errorMessage, get } from '../../lib/api';
import { keys } from '../../lib/cache';
import { useMe, useSession } from '../../lib/session';
import { CompanionAvatar } from '../../features/companion/CompanionAvatar';
import { Avatar } from '../../features/meet/Avatar';
import { Button, Loading, Notice, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { radii, spacing, useColors } from '../../ui/theme';

function timeLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export default function Matches() {
  const c = useColors();
  const me = useMe();
  const q = useQuery({ queryKey: keys.conversations, queryFn: () => get<ConversationSummaryDto[]>('/v1/conversations') });
  const all = q.data ?? [];
  const fresh = all.filter((x) => !x.lastMessage);
  const ongoing = all.filter((x) => x.lastMessage);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <Text variant="displayM" accessibilityRole="header" style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.sm }}>
          Matches
        </Text>
        <CompanionRow />
        <IntrosRow />
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <View style={{ padding: spacing.xl }}>
            <Notice tone="danger">{errorMessage(q.error)}</Notice>
            <Button label="Try again" onPress={() => q.refetch()} />
          </View>
        ) : all.length === 0 ? (
          <View style={{ padding: spacing.xl, gap: spacing.md }}>
            <Text variant="displayS">No matches yet</Text>
            <Text muted>When you and someone else both like each other, you can chat here.</Text>
            <Button label="Discover people" onPress={() => router.push('/discover')} />
          </View>
        ) : (
          <FlatList
            data={ongoing}
            keyExtractor={(x) => x.conversationId}
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
            ListHeaderComponent={
              fresh.length ? (
                <View style={{ paddingBottom: spacing.md }}>
                  <Text variant="overline" muted style={{ paddingHorizontal: spacing.xl, marginBottom: spacing.sm }}>
                    New matches
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.md }}>
                    {fresh.map((x) => (
                      <Pressable
                        key={x.conversationId}
                        accessibilityRole="button"
                        accessibilityLabel={`New match: ${x.other.displayName}. Start chatting.`}
                        onPress={() => router.push(`/chat/${x.conversationId}`)}
                        style={{ alignItems: 'center', gap: spacing.xxs, width: 76 }}
                      >
                        <Avatar uri={x.other.photos[0]?.thumbUrl} size={68} hidden={!!x.other.photosHidden} ring />
                        <Text variant="caption" numberOfLines={1}>
                          {x.other.displayName}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              <Text muted style={{ paddingHorizontal: spacing.xl }}>
                Say hello to your new matches above.
              </Text>
            }
            renderItem={({ item }) => {
              const last = item.lastMessage!;
              const unread = item.unreadCount > 0;
              const fromMe = last.senderId === me.user.id;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.other.displayName}. ${unread ? `${item.unreadCount} unread. ` : ''}${fromMe ? 'You: ' : ''}${last.kind === 'image' ? 'Photo' : last.kind === 'voice' ? 'Voice message' : last.body}`}
                  onPress={() => router.push(`/chat/${item.conversationId}`)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.md,
                    paddingHorizontal: spacing.xl,
                    paddingVertical: spacing.sm,
                    backgroundColor: pressed ? c.surface : 'transparent',
                  })}
                >
                  <Avatar uri={item.other.photos[0]?.thumbUrl} size={56} hidden={!!item.other.photosHidden} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
                      <Text variant="title" numberOfLines={1} style={{ flex: 1 }}>
                        {item.other.displayName}
                      </Text>
                      <Text variant="caption" muted>
                        {timeLabel(last.createdAt)}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                      <Text variant="secondary" muted={!unread} numberOfLines={1} style={{ flex: 1 }}>
                        {fromMe ? 'You: ' : ''}
                        {last.kind === 'image' ? 'Photo' : last.kind === 'voice' ? 'Voice message' : last.body}
                      </Text>
                      {unread ? (
                        <View style={{ minWidth: 22, height: 22, borderRadius: radii.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                          <Text variant="caption" color={c.onPrimary}>
                            {item.unreadCount}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

/** AI Best Friend, pinned above conversations when this copy of UNDO has it. */
function CompanionRow() {
  const c = useColors();
  const { capabilities } = useSession();
  const on = !!capabilities?.features.aiBestFriend;
  const state = useQuery({ queryKey: keys.companion, queryFn: () => get<CompanionStateDto>('/v1/companion'), enabled: on });
  if (!on) return null;
  const name = state.data?.settings?.nickname;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ? `${name}, your AI Best Friend. An AI, not a person.` : 'AI Best Friend. An AI to talk things through. Set it up.'}
      onPress={() => router.push('/companion')}
      testID="companion-row"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        marginHorizontal: spacing.md,
        marginBottom: spacing.sm,
        paddingHorizontal: spacing.sm,
        paddingVertical: spacing.sm,
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: pressed ? c.surface : 'transparent',
      })}
    >
      <CompanionAvatar size={48} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="title" numberOfLines={1}>
          {name ?? 'AI Best Friend'}
        </Text>
        <Text variant="secondary" muted numberOfLines={1}>
          {name ? 'Your AI Best Friend · not a person' : 'Advice, date ideas and help with replies'}
        </Text>
      </View>
      <View style={{ transform: [{ rotate: '180deg' }] }}>
        <Icon name="back" size={16} color={c.textSecondary} />
      </View>
    </Pressable>
  );
}

/** Intros from friends: how many are waiting for an answer. */
function IntrosRow() {
  const c = useColors();
  const { capabilities } = useSession();
  const on = !!capabilities?.features.matchmaker;
  const intros = useQuery({ queryKey: keys.intros, queryFn: () => get<IntrosDto>('/v1/intros'), enabled: on });
  if (!on) return null;
  const waiting = intros.data?.received.filter((i) => i.state === 'waiting_for_you').length ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={waiting ? `Intros: ${waiting} waiting for your answer` : 'Intros from friends, and introduce two friends'}
      onPress={() => router.push('/intros')}
      testID="intros-row"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        marginHorizontal: spacing.md,
        marginBottom: spacing.sm,
        paddingHorizontal: spacing.sm,
        paddingVertical: spacing.sm,
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor: waiting ? c.accent : c.border,
        backgroundColor: pressed ? c.surface : 'transparent',
      })}
    >
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="people" color={c.accent} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="title" numberOfLines={1}>
          Intros
        </Text>
        <Text variant="secondary" muted numberOfLines={1}>
          {waiting ? `${waiting} waiting for your answer` : 'Friends introducing people, and you introducing friends'}
        </Text>
      </View>
      {waiting ? (
        <View style={{ minWidth: 22, height: 22, borderRadius: radii.pill, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
          <Text variant="caption" color={c.onAccent}>
            {waiting}
          </Text>
        </View>
      ) : (
        <View style={{ transform: [{ rotate: '180deg' }] }}>
          <Icon name="back" size={16} color={c.textSecondary} />
        </View>
      )}
    </Pressable>
  );
}
