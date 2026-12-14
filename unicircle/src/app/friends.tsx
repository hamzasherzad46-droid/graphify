import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Card, Input, Row, SheetHeader } from '@/components/ui';
import { actions, useApp } from '@/store';
import { colors, space, type } from '@/lib/theme';

export default function Friends() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const match = (name: string, course: string) => !q.trim() || `${name} ${course}`.toLowerCase().includes(q.toLowerCase());
  const friends = s.people.filter((p) => s.friends.includes(p.id) && match(p.name, p.course));
  const suggestions = s.people.filter((p) => !s.friends.includes(p.id) && !s.friendRequests.includes(p.id) && match(p.name, p.course));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Friends" onClose={() => router.back()} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <Input placeholder="Search classmates by name or course" value={q} onChangeText={setQ} />
        <Text style={[type.heading, { marginTop: space.md, marginBottom: space.md }]}>Your circle</Text>
        <View style={{ gap: space.sm }}>
          {friends.map((p) => (
            <Card key={p.id} style={{ padding: space.md }}>
              <Row gap={space.md}>
                <Avatar name={p.name} color={p.color} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>{p.name}</Text>
                  <Text style={type.caption} numberOfLines={1}>
                    {p.status || `${p.course} · ${p.year}`}
                  </Text>
                </View>
                <Button label="Message" small variant="secondary" onPress={() => router.push(`/chat/${actions.threadWith(p.id)}`)} />
              </Row>
            </Card>
          ))}
        </View>
        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.md }]}>People on your course</Text>
        <View style={{ gap: space.sm }}>
          {suggestions.map((p) => (
            <Card key={p.id} style={{ padding: space.md }}>
              <Row gap={space.md}>
                <Avatar name={p.name} color={p.color} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>{p.name}</Text>
                  <Text style={type.caption}>
                    {p.course} · {p.year}
                  </Text>
                </View>
                <Button label="Add" icon="person-add-outline" small onPress={() => actions.addFriend(p.id)} />
              </Row>
            </Card>
          ))}
          {!suggestions.length && <Text style={type.caption}>No more suggestions right now.</Text>}
        </View>
      </ScrollView>
    </View>
  );
}
