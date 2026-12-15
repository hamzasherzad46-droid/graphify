import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Empty, FadeIn, PressableScale, Row, Screen, Segmented } from '@/components/ui';
import { FriendsPanel } from '@/components/friends-panel';
import { actions, personById, useApp, photoOf } from '@/store';
import { ConnectionHint } from '@/components/connection';
import { colors, radius, space, type } from '@/lib/theme';
import { timeAgo } from '@/lib/date';

type Tab = 'Messages' | 'Friends';

/** Circle: your messages, and your friends (with finding flatmates). Nothing else. */
export default function Circle() {
  const s = useApp();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'Friends' ? 'Friends' : 'Messages');
  useEffect(() => {
    if (params.tab === 'Friends' || params.tab === 'Messages') setTab(params.tab);
  }, [params.tab]);
  const requests = s.friendRequests.length;
  const friendsLabel = requests ? `Friends · ${requests}` : 'Friends';

  return (
    <Screen title="Circle">
      <Segmented
        options={['Messages', friendsLabel]}
        value={tab === 'Messages' ? 'Messages' : friendsLabel}
        onChange={(v) => setTab(v === 'Messages' ? 'Messages' : 'Friends')}
        style={{ marginHorizontal: space.xl }}
      />
      {tab === 'Messages' ? (
        <Messages onFindFriends={() => setTab('Friends')} />
      ) : (
        <FadeIn style={{ marginTop: space.xl }}>
          <FriendsPanel />
        </FadeIn>
      )}
    </Screen>
  );
}

function OnlineDot({ size }: { size: number }) {
  return (
    <View
      style={{ position: 'absolute', right: 0, bottom: 0, width: size, height: size, borderRadius: size / 2, backgroundColor: colors.success, borderWidth: 2, borderColor: colors.bg }}
      accessibilityLabel="Online"
    />
  );
}

function Messages({ onFindFriends }: { onFindFriends: () => void }) {
  const s = useApp();
  const friends = s.people.filter((p) => s.friends.includes(p.id)).sort((a, b) => Number(!!b.online) - Number(!!a.online) || a.name.localeCompare(b.name));
  const threads = s.threads
    .filter((t) => t.messages.length)
    .sort((a, b) => (b.messages[b.messages.length - 1]?.at || '').localeCompare(a.messages[a.messages.length - 1]?.at || ''));

  return (
    <FadeIn style={{ marginTop: space.lg }}>
      <ConnectionHint style={{ marginBottom: space.sm }} />
      {friends.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.lg, paddingHorizontal: space.xl, paddingBottom: space.xl }}>
          {friends.map((p) => (
            <PressableScale
              key={p.id}
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: actions.threadWith(p.id) } })}
              accessibilityLabel={`Message ${p.name}`}
              style={{ alignItems: 'center', width: 64 }}
            >
              <View>
                <Avatar name={p.name} color={p.color} size={56} photo={photoOf(s, p.id)} />
                {p.online && <OnlineDot size={16} />}
              </View>
              <Text style={[type.caption, { color: colors.ink, marginTop: 8 }]} numberOfLines={1}>
                {p.name.split(' ')[0]}
              </Text>
            </PressableScale>
          ))}
        </ScrollView>
      )}
      <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
        {threads.map((t) => {
          const p = personById(s, t.participantIds[0]);
          const last = t.messages[t.messages.length - 1];
          return (
            <PressableScale
              key={t.id}
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: t.id } })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border }}
            >
              <View>
                <Avatar name={p.name} color={p.color} size={48} photo={photoOf(s, p.id)} />
                {p.online && <OnlineDot size={14} />}
              </View>
              <View style={{ flex: 1 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={[type.bodyStrong, { flexShrink: 1 }]} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={type.caption}>{last.pending ? 'Sending…' : timeAgo(last.at)}</Text>
                </Row>
                <Text style={[type.caption, { marginTop: 3 }, t.unread ? { color: colors.ink, fontWeight: '700' } : null]} numberOfLines={2}>
                  {`${last.fromId === 'me' ? 'You: ' : ''}${last.text}`}
                </Text>
              </View>
              {t.unread > 0 && (
                <View style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.white, fontSize: 12, fontWeight: '700' }}>{t.unread}</Text>
                </View>
              )}
            </PressableScale>
          );
        })}
        {!threads.length && (
          <Empty
            icon="chatbubbles-outline"
            title="No messages yet"
            body={friends.length ? 'Tap a friend above to say hello. Messages arrive instantly.' : 'Add your friends, then message them here. Messages arrive instantly.'}
            action={friends.length ? undefined : 'Find friends'}
            onAction={onFindFriends}
          />
        )}
      </View>
      {threads.length > 0 && (
        <Row gap={6} style={{ justifyContent: 'center', marginTop: space.xl }}>
          <Ionicons name="lock-closed-outline" size={13} color={colors.textFaint} />
          <Text style={type.caption}>Messages are private to the two of you</Text>
        </Row>
      )}
    </FadeIn>
  );
}
