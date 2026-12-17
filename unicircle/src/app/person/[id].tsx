import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Card, PressableScale, Row, SheetHeader } from '@/components/ui';
import { showToast } from '@/lib/toast';
import { FriendButton, MutualFriends } from '@/components/people';
import { actions, canMessage, personById, relationship, useApp, photoOf } from '@/store';
import { colors, space, type } from '@/lib/theme';
import { matchScore, moveInLabel, priceLabel } from '@/lib/flatmates';
import type { FlatmateListing, ReportReason } from '@/data/types';

const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: 'photo', label: 'Inappropriate photo' },
  { id: 'hate', label: 'Racism or hate' },
  { id: 'sexual', label: 'Sexual content' },
  { id: 'violence', label: 'Violence, threats or extremism' },
  { id: 'harassment', label: 'Bullying or harassment' },
  { id: 'fake', label: 'Fake profile' },
  { id: 'other', label: 'Something else' },
];

/**
 * A student's profile: who they are and where they study, nothing more. Friendship is mutual
 * (no followers, no counts) and shown as friends in common. Personal details such as lifestyle
 * and a bio belong in the flatmate listing, which is linked from here when they have one.
 */
export default function PersonProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const p = personById(s, id);
  const rel = relationship(s, id);
  const isMe = rel === 'me';
  const first = isMe ? 'You' : p.name.split(' ')[0];
  const sameCourse = !isMe && p.course && s.profile.course?.toLowerCase().includes(p.course.toLowerCase());

  // Their flatmate listing. Your own comes from your flatmate profile, if it's visible.
  const listing: FlatmateListing | undefined = isMe
    ? s.myFlatmate?.visible
      ? { ...s.myFlatmate, id: 'mine', personId: 'me', verified: true, postedAt: s.myFlatmate.updatedAt }
      : undefined
    : s.flatmates.find((l) => l.personId === id);
  const match = listing && !isMe && s.myFlatmate ? matchScore(s.myFlatmate, listing) : undefined;


  const [reporting, setReporting] = useState(false);
  const reported = s.reports?.find((r) => r.personId === id);
  const report = (reason: ReportReason) => {
    actions.report(id, reason);
    setReporting(false);
    showToast({ title: 'Thanks for reporting', body: `${first}’s photo is hidden for you while it’s reviewed. They won’t know it was you.`, quiet: true });
  };

  const message = () => router.push({ pathname: '/chat/[id]', params: { id: actions.threadWith(id) } });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={isMe ? 'Your profile' : ''} onClose={() => router.back()} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 48 }} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'center', paddingHorizontal: space.xl }}>
          <Avatar name={p.name} color={p.color} size={92} photo={photoOf(s, id)} />
          <Text style={[type.title, { marginTop: space.md }]}>{p.name}</Text>
          <Text style={[type.caption, { marginTop: 2 }]}>
            {p.course} · {p.year}
          </Text>
          <Row gap={4} style={{ justifyContent: 'center' }}>
            <Text style={type.caption}>{isMe ? s.profile.university : p.university}</Text>
            {(isMe ? s.account?.verified : p.verified) ? <Ionicons name="checkmark-circle" size={15} color={colors.blue} accessibilityLabel="Verified student" /> : null}
          </Row>
          {!isMe && p.online && (
            <Row gap={6} style={{ marginTop: space.xs }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success }} />
              <Text style={[type.caption, { color: colors.success, fontWeight: '600' }]}>Online now</Text>
            </Row>
          )}
          {!isMe && (
            <View style={{ marginTop: space.lg }}>
              <MutualFriends id={id} center empty={sameCourse ? 'On your course' : 'No friends in common yet'} />
            </View>
          )}
        </View>

        {/* Actions */}
        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          {isMe ? (
            <Button label="Edit profile" icon="create-outline" variant="secondary" onPress={() => router.push('/profile')} />
          ) : rel === 'incoming' ? (
            <Card tone="lavender" style={{ padding: space.lg }}>
              <Text style={[type.bodyStrong, { textAlign: 'center' }]}>{first} wants to be friends</Text>
              <Row gap={space.sm} style={{ marginTop: space.md }}>
                <Button label="Decline" variant="ghost" style={{ flex: 1 }} onPress={() => actions.declineFriend(id)} />
                <FriendButton id={id} style={{ flex: 1 }} />
              </Row>
            </Card>
          ) : (
            <Row gap={space.sm}>
              <FriendButton id={id} style={{ flex: 1 }} />
              {canMessage(s, id) && <Button label="Message" icon="chatbubble-outline" variant={rel === 'friends' ? 'primary' : 'ghost'} style={{ flex: 1 }} onPress={message} />}
            </Row>
          )}
          {rel === 'sent' && <Text style={[type.caption, { textAlign: 'center', marginTop: space.sm }]}>You’ll be friends once {first} accepts.</Text>}
          {rel === 'none' && !canMessage(s, id) && <Text style={[type.caption, { textAlign: 'center', marginTop: space.sm }]}>Once you’re friends, you can message each other.</Text>}
        </View>

        {/* Flatmates, built into the profile */}
        {listing ? (
          <>
            <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.sm }]}>Flatmates</Text>
            <View style={{ paddingHorizontal: space.xl }}>
              <Card
                onPress={() => (isMe ? router.push('/flatmates/setup') : router.push({ pathname: '/flatmates/[id]', params: { id: listing.id } }))}
                style={{ padding: space.lg }}
              >
                <Row gap={space.md}>
                  <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="home" size={20} color={colors.lavender} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong}>
                      {listing.kind === 'room' ? `${listing.rooms === 1 ? 'Room' : `${listing.rooms} rooms`} to fill` : 'Looking for flatmates'}
                    </Text>
                    <Text style={type.caption} numberOfLines={1}>
                      {priceLabel(listing)} · {listing.areas[0]} · {moveInLabel(listing.moveIn)}
                    </Text>
                  </View>
                  {match ? (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 18, fontWeight: '700', color: colors.blue }}>{match.score}%</Text>
                      <Text style={[type.caption, { fontSize: 13 }]}>match</Text>
                    </View>
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  )}
                </Row>
              </Card>
            </View>
          </>
        ) : isMe ? (
          <>
            <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.sm }]}>Flatmates</Text>
            <View style={{ paddingHorizontal: space.xl }}>
              <Card tone="lavender" onPress={() => router.push(s.myFlatmate ? '/flatmates/setup' : '/flatmates')}>
                <Row gap={space.md}>
                  <Ionicons name="home-outline" size={20} color={colors.lavenderInk} />
                  <Text style={[type.bodyStrong, { flex: 1 }]}>{s.myFlatmate ? 'Your flatmate profile is hidden' : 'Looking for flatmates? Add it to your profile'}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.lavenderInk} />
                </Row>
              </Card>
            </View>
          </>
        ) : null}

        <Text style={[type.caption, { textAlign: 'center', marginTop: space.xxl, paddingHorizontal: space.xl }]}>
          Friendships on UniCircle are mutual. No followers, no counts.
        </Text>

        {!isMe && (
          <View style={{ paddingHorizontal: space.xl, marginTop: space.xl, alignItems: 'center' }}>
            {reported ? (
              <Row gap={6}>
                <Ionicons name="flag" size={13} color={colors.textFaint} />
                <Text style={type.caption}>You reported this profile. Their photo is hidden for you.</Text>
              </Row>
            ) : reporting ? (
              <Card style={{ width: '100%', padding: space.lg }}>
                <Text style={type.bodyStrong}>What’s wrong?</Text>
                <Text style={[type.caption, { marginTop: 2, marginBottom: space.sm }]}>Reports are private. {first} won’t know it was you.</Text>
                {REPORT_REASONS.map((r, i) => (
                  <PressableScale
                    key={r.id}
                    onPress={() => report(r.id)}
                    style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, flexDirection: 'row', alignItems: 'center' }}
                  >
                    <Text style={[type.body, { flex: 1 }]}>{r.label}</Text>
                    <Ionicons name="chevron-forward" size={14} color={colors.textFaint} />
                  </PressableScale>
                ))}
                <Button label="Cancel" small variant="ghost" style={{ marginTop: space.sm }} onPress={() => setReporting(false)} />
              </Card>
            ) : (
              <PressableScale onPress={() => setReporting(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 }}>
                <Ionicons name="flag-outline" size={13} color={colors.textFaint} />
                <Text style={type.caption}>Report profile</Text>
              </PressableScale>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
