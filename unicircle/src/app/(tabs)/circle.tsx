import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Card, Empty, FadeIn, IconButton, PressableScale, Row, Screen, Section, Segmented, Tag } from '@/components/ui';
import { PostCard } from '@/components/post';
import { actions, mutualFriends, mutualLabel, personById, useApp, photoOf } from '@/store';
import { openPerson, befriend } from '@/components/people';
import { colors, radius, space, type } from '@/lib/theme';
import { timeAgo } from '@/lib/date';

type Tab = 'Feed' | 'Messages' | 'Communities';

export default function Circle() {
  const s = useApp();
  const [tab, setTab] = useState<Tab>('Feed');
  const unread = s.threads.reduce((a, t) => a + t.unread, 0);

  return (
    <Screen
      title="Circle"
      right={
        <Row>
          <IconButton icon="people-outline" label="Friends" onPress={() => router.push('/friends')} />
          <IconButton icon="create-outline" label="New post" onPress={() => router.push('/compose')} />
        </Row>
      }
    >
      <Segmented options={['Feed', 'Messages', 'Communities'] as Tab[]} value={tab} onChange={setTab} style={{ marginHorizontal: space.xl }} />
      {tab === 'Feed' && <Feed />}
      {tab === 'Messages' && <Messages />}
      {tab === 'Communities' && <Communities />}
    </Screen>
  );
}

function Feed() {
  const s = useApp();
  const joined = new Set(s.communities.filter((c) => c.joined).map((c) => c.id));
  const friends = new Set([...s.friends, 'me']);
  // Chronological, from friends and joined communities only. No ranking for engagement.
  const posts = s.posts.filter((p) => friends.has(p.authorId) || (p.communityId && joined.has(p.communityId))).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <FadeIn style={{ marginTop: space.lg }}>
      {s.friendRequests.length > 0 && (
        <View style={{ paddingHorizontal: space.xl, marginBottom: space.lg, gap: space.md }}>
          {s.friendRequests.map((id) => {
            const p = personById(s, id);
            return (
              <Card key={id} tone="lavender" style={{ padding: space.lg }}>
                <PressableScale onPress={() => openPerson(id)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  <Avatar name={p.name} color={p.color} size={48} photo={photoOf(s, p.id)} />
                  <View style={{ flex: 1 }}>
                    <Text style={[type.micro, { color: colors.lavenderInk, marginBottom: 2 }]}>Friend request</Text>
                    <Text style={type.bodyStrong}>{p.name}</Text>
                    <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={2}>
                      {mutualLabel(mutualFriends(s, id)) || `${p.course} · ${p.year}`}
                    </Text>
                  </View>
                </PressableScale>
                <Row gap={space.sm} style={{ marginTop: space.lg }}>
                  <Button label="Not now" small variant="ghost" style={{ flex: 1 }} onPress={() => actions.declineFriend(id)} />
                  <Button label="Accept" icon="checkmark" small style={{ flex: 1 }} onPress={() => befriend(id)} />
                </Row>
              </Card>
            );
          })}
        </View>
      )}
      <PressableScale
        onPress={() => router.push('/compose')}
        style={{
          marginHorizontal: space.xl,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingVertical: space.md,
          paddingLeft: space.md,
          paddingRight: space.lg,
          backgroundColor: colors.surface,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Avatar name={s.profile.name || 'You'} color={colors.lavenderInk} size={38} photo={s.profile.photo?.uri} />
        <Text style={[type.body, { color: colors.textMuted, flex: 1 }]} numberOfLines={1}>
          Share with your circle…
        </Text>
        <Ionicons name="image-outline" size={20} color={colors.textMuted} />
      </PressableScale>
      <View style={{ paddingHorizontal: space.xl, gap: space.lg, marginTop: space.xl }}>
        {posts.map((p) => (
          <PostCard key={p.id} post={p} />
        ))}
        {!posts.length && <Empty icon="people-outline" title="Your circle is quiet" body="Add friends or join your course communities to see posts here." />}
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.md }]}>You’re all caught up · no follower counts, ever</Text>
      </View>
    </FadeIn>
  );
}

function Messages() {
  const s = useApp();
  const threads = [...s.threads].sort((a, b) => (b.messages[b.messages.length - 1]?.at || '').localeCompare(a.messages[a.messages.length - 1]?.at || ''));
  return (
    <FadeIn style={{ marginTop: space.lg }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.lg, paddingHorizontal: space.xl, paddingBottom: space.xl }}>
        {s.friends.map((id) => {
          const p = personById(s, id);
          return (
            <PressableScale key={id} onPress={() => router.push(`/chat/${actions.threadWith(id)}`)} style={{ alignItems: 'center', width: 64 }}>
              <Avatar name={p.name} color={p.color} size={56} photo={photoOf(s, p.id)} />
              <Text style={[type.caption, { color: colors.ink, marginTop: 8 }]} numberOfLines={1}>
                {p.name.split(' ')[0]}
              </Text>
            </PressableScale>
          );
        })}
      </ScrollView>
      <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
        {threads.map((t) => {
          const people = t.participantIds.map((id) => personById(s, id));
          const last = t.messages[t.messages.length - 1];
          const title = t.title || people[0]?.name;
          return (
            <PressableScale
              key={t.id}
              onPress={() => router.push(`/chat/${t.id}`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border }}
            >
              {t.title ? (
                <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: colors.lavenderSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="people" size={22} color={colors.lavenderInk} />
                </View>
              ) : (
                <Avatar name={title} color={people[0]?.color} size={48} photo={people.length === 1 ? photoOf(s, people[0].id) : undefined} />
              )}
              <View style={{ flex: 1 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={[type.bodyStrong, { flexShrink: 1 }]} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={type.caption}>{last ? timeAgo(last.at) : ''}</Text>
                </Row>
                <Text style={[type.caption, { marginTop: 3 }, t.unread ? { color: colors.ink, fontWeight: '700' } : null]} numberOfLines={2}>
                  {last ? `${last.fromId === 'me' ? 'You: ' : ''}${last.text}` : 'Say hello 👋'}
                </Text>
              </View>
              {t.unread > 0 && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.blue }} />}
            </PressableScale>
          );
        })}
      </View>
    </FadeIn>
  );
}

function Communities() {
  const s = useApp();
  const joined = s.communities.filter((c) => c.joined);
  const discover = s.communities.filter((c) => !c.joined);
  const icon = { University: 'school', Course: 'book', 'Year group': 'people', Module: 'albums', 'Study group': 'bulb' } as const;
  const Item = ({ c }: { c: (typeof s.communities)[number] }) => (
    <Card onPress={() => router.push(`/community/${c.id}`)} style={{ padding: space.lg }}>
      <Row gap={space.md}>
        <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c.joined ? colors.navy : colors.lavenderSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon[c.kind]} size={20} color={c.joined ? colors.lavender : colors.lavenderInk} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong} numberOfLines={2}>
            {c.name}
          </Text>
          <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={2}>
            {c.kind} · {c.description}
          </Text>
        </View>
        {!c.joined && <Button label="Join" small variant="secondary" onPress={() => actions.toggleCommunity(c.id)} />}
      </Row>
    </Card>
  );
  return (
    <FadeIn>
      <Section title="Your communities">
        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          {joined.map((c) => (
            <Item key={c.id} c={c} />
          ))}
        </View>
      </Section>
      <Section title="Discover">
        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          {discover.map((c) => (
            <Item key={c.id} c={c} />
          ))}
          {!discover.length && <Tag label="You’ve joined every community nearby" />}
        </View>
      </Section>
    </FadeIn>
  );
}
