import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Share, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Group, Input, Row } from './ui';
import { FriendButton, MessageButton, PersonRow } from './people';
import { actions, personById, useApp } from '@/store';
import { searchPeople, socialAvailable } from '@/lib/social';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import type { Person } from '@/data/types';

function Heading({ children }: { children: string }) {
  return <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.md }]}>{children}</Text>;
}

/** Share a link to UniCircle, so friends from your course can join. */
async function invite() {
  const url = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://unicircle-fpnq.onrender.com';
  const message = `I’m on UniCircle. Add me: ${url}`;
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.share) {
      await navigator.clipboard?.writeText(message);
      showToast({ title: 'Invite link copied', body: 'Paste it into a chat with your friends.', quiet: true });
    } else await Share.share({ message });
  } catch {
    /* closed the share sheet */
  }
}

/**
 * Friends: requests waiting for you, the friends you have, and finding students to add.
 * Used on the Circle tab and on the Friends screen.
 */
export function FriendsPanel() {
  const s = useApp();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Person[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Ask the server as you type (and for suggestions when the box is empty).
  useEffect(() => {
    if (!socialAvailable) return;
    let live = true;
    const t = setTimeout(
      async () => {
        setSearching(true);
        try {
          const r = await searchPeople(q.trim());
          if (live) setFound(r);
        } catch {
          if (live) setFound([]);
        } finally {
          if (live) setSearching(false);
        }
      },
      q ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, s.account?.id]);

  const match = (p: Person) => !q.trim() || `${p.name} ${p.course} ${p.university || ''}`.toLowerCase().includes(q.trim().toLowerCase());
  const requests = s.friendRequests.map((id) => personById(s, id)).filter(match);
  const friends = s.people.filter((p) => s.friends.includes(p.id) && match(p)).sort((a, b) => Number(!!b.online) - Number(!!a.online) || a.name.localeCompare(b.name));
  const others = (found || []).filter((p) => !s.friends.includes(p.id) && !s.friendRequests.includes(p.id));

  return (
    <View>
      <View style={{ paddingHorizontal: space.xl }}>
        <Card onPress={() => router.push('/flatmates')} style={{ padding: space.lg, marginBottom: space.xl }}>
          <Row gap={space.md}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.warningSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="home" size={20} color={colors.warning} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>Find flatmates</Text>
              <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={2}>
                {s.myFlatmate?.visible ? `Your listing is up · ${s.flatmates.length} other ${s.flatmates.length === 1 ? 'student' : 'students'} looking` : 'Rooms and housemates, matched to how you live'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={colors.textFaint} />
          </Row>
        </Card>
        <Input placeholder="Search students by name, course or uni" value={q} onChangeText={setQ} />
        <Text style={[type.caption, { marginTop: -space.xs }]}>Friendships are mutual. Both of you say yes, then you can message each other.</Text>
      </View>

      {requests.length > 0 && (
        <>
          <Heading>Friend requests</Heading>
          <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
            {requests.map((p) => (
              <Card key={p.id} tone="lavender" style={{ padding: space.lg }}>
                <PersonRow person={p} />
                <Row gap={space.sm} style={{ marginTop: space.md }}>
                  <Button label="Not now" small variant="ghost" style={{ flex: 1 }} onPress={() => actions.declineFriend(p.id)} />
                  <View style={{ flex: 1 }}>
                    <FriendButton id={p.id} small />
                  </View>
                </Row>
              </Card>
            ))}
          </View>
        </>
      )}

      <Heading>Your friends</Heading>
      {friends.length ? (
        <Group>
          {friends.map((p) => (
            <View key={p.id} style={{ padding: space.lg }}>
              <PersonRow person={p} right={<MessageButton id={p.id} />} />
            </View>
          ))}
        </Group>
      ) : (
        <Text style={[type.caption, { marginHorizontal: space.xl }]}>{q ? 'No friends match that search.' : 'No friends yet. Find people you know below.'}</Text>
      )}

      <Row style={{ marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.md, justifyContent: 'space-between' }}>
        <Text style={type.micro}>{q.trim() ? 'Students' : 'People you may know'}</Text>
        {searching && <ActivityIndicator size="small" color={colors.textFaint} />}
      </Row>
      {!socialAvailable ? (
        <Text style={[type.caption, { marginHorizontal: space.xl }]}>Finding students needs an internet connection.</Text>
      ) : others.length ? (
        <Group>
          {others.map((p) => (
            <View key={p.id} style={{ padding: space.lg }}>
              <PersonRow person={p} subtitle={[p.course, p.year, p.university].filter(Boolean).join(' · ')} below={<FriendButton id={p.id} small />} />
            </View>
          ))}
        </Group>
      ) : found ? (
        <Text style={[type.caption, { marginHorizontal: space.xl }]}>{q.trim() ? 'No students match that search.' : 'No suggestions yet. Invite friends from your course and they’ll show up here.'}</Text>
      ) : null}

      <Button label="Invite a friend" icon="share-outline" variant="secondary" style={{ marginHorizontal: space.xl, marginTop: space.xl }} onPress={invite} />
    </View>
  );
}
