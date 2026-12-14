import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Group, Input, Row, SheetHeader } from '@/components/ui';
import { FriendButton, PersonRow } from '@/components/people';
import { actions, mutualFriends, useApp } from '@/store';
import { colors, space, type } from '@/lib/theme';

function Heading({ children }: { children: string }) {
  return <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.sm }]}>{children}</Text>;
}

export default function Friends() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const match = (name: string, course: string) => !q.trim() || `${name} ${course}`.toLowerCase().includes(q.toLowerCase());

  const requests = s.people.filter((p) => s.friendRequests.includes(p.id) && match(p.name, p.course));
  const friends = s.people.filter((p) => s.friends.includes(p.id) && match(p.name, p.course));
  const myCourse = (s.profile.course || '').toLowerCase();
  // People you may know: most friends in common first, then people on your course.
  const others = s.people
    .filter((p) => !s.friends.includes(p.id) && !s.friendRequests.includes(p.id) && match(p.name, p.course))
    .map((p) => ({ p, mutual: mutualFriends(s, p.id).length, course: myCourse.includes(p.course.toLowerCase()) ? 1 : 0 }))
    .sort((a, b) => b.mutual - a.mutual || b.course - a.course);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Friends" onClose={() => router.back()} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingHorizontal: space.xl }}>
          <Input placeholder="Search students by name or course" value={q} onChangeText={setQ} />
          <Text style={[type.caption, { marginTop: -space.xs }]}>Friendships are mutual. Both of you have to say yes, and nobody sees a count.</Text>
        </View>

        {requests.length > 0 && (
          <>
            <Heading>Requests</Heading>
            <View style={{ paddingHorizontal: space.xl, gap: space.sm }}>
              {requests.map((p) => (
                <Card key={p.id} tone="lavender" style={{ padding: space.lg }}>
                  <PersonRow person={p} />
                  <Row gap={space.sm} style={{ marginTop: space.md }}>
                    <Button label="Decline" small variant="ghost" style={{ flex: 1 }} onPress={() => actions.declineFriend(p.id)} />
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
                <PersonRow
                  person={p}
                  right={<Button label="Message" small variant="secondary" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: actions.threadWith(p.id) } })} />}
                />
              </View>
            ))}
          </Group>
        ) : (
          <Text style={[type.caption, { marginHorizontal: space.xl }]}>{q ? 'No friends match that search.' : 'No friends yet. Add people you know below.'}</Text>
        )}

        <Heading>People you may know</Heading>
        {others.length ? (
          <Group>
            {others.map(({ p }) => (
              <View key={p.id} style={{ padding: space.lg }}>
                <PersonRow person={p} right={<FriendButton id={p.id} small />} />
              </View>
            ))}
          </Group>
        ) : (
          <Text style={[type.caption, { marginHorizontal: space.xl }]}>No more suggestions right now.</Text>
        )}
      </ScrollView>
    </View>
  );
}
