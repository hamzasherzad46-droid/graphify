import { Alert, Platform, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Button, Row } from './ui';
import { actions, getState, mutualFriends, mutualLabel, personById, relationship, useApp, photoOf } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import type { Person } from '@/data/types';

export const openPerson = (id: string) => (id === 'me' ? router.push('/person/me') : router.push({ pathname: '/person/[id]', params: { id } }));

/** Overlapping avatars of friends you share, plus "Friends with Jay and Mia". Never a count of followers. */
export function MutualFriends({ id, size = 24, center, empty }: { id: string; size?: number; center?: boolean; empty?: string }) {
  const s = useApp();
  const mutual = mutualFriends(s, id);
  if (!mutual.length) return empty ? <Text style={[type.caption, center && { textAlign: 'center' }]}>{empty}</Text> : null;
  return (
    <Row gap={space.sm} style={center ? { justifyContent: 'center' } : undefined}>
      <View style={{ flexDirection: 'row' }}>
        {mutual.slice(0, 3).map((p, i) => (
          <View key={p.id} style={{ marginLeft: i ? -size * 0.35 : 0, borderRadius: size, borderWidth: 2, borderColor: colors.bg }}>
            <Avatar name={p.name} color={p.color} size={size} photo={photoOf(s, p.id)} />
          </View>
        ))}
      </View>
      <Text style={[type.caption, { flexShrink: 1 }]} numberOfLines={1}>
        {mutualLabel(mutual)}
      </Text>
    </Row>
  );
}

function confirm(title: string, body: string, action: string, go: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${body}`)) go();
  } else Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: go }]);
}

/** One button for every state of a mutual friendship. */
/** Send a request, or accept theirs, and say what happened. */
export function befriend(id: string) {
  const st = getState();
  const name = personById(st, id).name.split(' ')[0];
  const accepting = st.friendRequests.includes(id);
  actions.requestFriend(id);
  showToast(accepting ? { title: `You’re friends with ${name}`, body: 'You can message each other now.' } : { title: 'Request sent', body: `You’ll be friends once ${name} accepts.` });
}

export function FriendButton({ id, small, style }: { id: string; small?: boolean; style?: object }) {
  const s = useApp();
  const rel = relationship(s, id);
  const first = personById(s, id).name.split(' ')[0];
  if (rel === 'me') return null;
  if (rel === 'friends')
    return (
      <Button
        label="Friends"
        icon="checkmark"
        small={small}
        variant="secondary"
        style={style}
        onPress={() => confirm(`Remove ${first}?`, 'You’ll stop seeing each other’s posts. They won’t be notified.', 'Remove', () => actions.removeFriend(id))}
      />
    );
  if (rel === 'sent') return <Button label="Requested" icon="time-outline" small={small} variant="ghost" style={style} onPress={() => actions.cancelRequest(id)} />;
  if (rel === 'incoming') return <Button label="Accept" icon="checkmark" small={small} style={style} onPress={() => befriend(id)} />;
  return <Button label="Add friend" icon="person-add-outline" small={small} style={style} onPress={() => befriend(id)} />;
}

/** A person in a list: tap to open their profile. Subtitle prefers friends you share over course. */
export function PersonRow({ person: p, right, subtitle }: { person: Person; right?: React.ReactNode; subtitle?: string }) {
  const s = useApp();
  const mutual = mutualFriends(s, p.id);
  return (
    <Pressable onPress={() => openPerson(p.id)} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Row gap={space.md}>
        <Avatar name={p.name} color={p.color} size={46} photo={photoOf(s, p.id)} />
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={type.caption} numberOfLines={1}>
            {subtitle ?? `${p.course} · ${p.year}`}
          </Text>
          {mutual.length > 0 && !subtitle && (
            <Text style={[type.caption, { fontSize: 13, color: colors.lavenderInk }]} numberOfLines={1}>
              {mutualLabel(mutual)}
            </Text>
          )}
        </View>
        {right}
      </Row>
    </Pressable>
  );
}
