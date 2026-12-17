import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Card, Chip, Empty, FadeIn, Row, SheetHeader, Tag } from '@/components/ui';
import { actions, mutualFriends, mutualLabel, personById, useApp, photoOf } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { matchScore, moveInLabel, priceLabel, type Match } from '@/lib/flatmates';
import type { FlatmateListing } from '@/data/types';
import { useNeedsVerify, VerifyUni } from '@/components/verify-uni';

type Filter = 'Best matches' | 'Rooms' | 'Looking' | 'Saved';
const FILTERS: Filter[] = ['Best matches', 'Rooms', 'Looking', 'Saved'];

export default function Flatmates() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<Filter>('Best matches');
  const me = s.myFlatmate;
  const needsVerify = useNeedsVerify();

  const list = useMemo(() => {
    const scored = s.flatmates.map((l) => ({ l, m: me ? matchScore(me, l) : undefined }));
    const shown = scored.filter(({ l }) =>
      filter === 'Rooms' ? l.kind === 'room' : filter === 'Looking' ? l.kind === 'seeking' : filter === 'Saved' ? s.savedFlatmates.includes(l.id) : true,
    );
    return shown.sort((a, b) => (b.m?.score ?? 0) - (a.m?.score ?? 0) || b.l.postedAt.localeCompare(a.l.postedAt));
  }, [s.flatmates, s.savedFlatmates, me, filter]);

  if (needsVerify)
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title="Find flatmates" onClose={() => router.back()} closeIcon="chevron-back" />
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
          <VerifyUni />
        </ScrollView>
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Find flatmates" onClose={() => router.back()} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 48 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: space.xl }}>
          {me ? (
            <Card onPress={() => router.push('/flatmates/setup')} style={{ padding: space.lg }}>
              <Row gap={space.md}>
                <Avatar name={s.profile.name || 'You'} color={colors.lavenderInk} size={44} photo={s.profile.photo?.uri} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>Your flatmate profile</Text>
                  <Text style={type.caption} numberOfLines={1}>
                    {me.kind === 'room' ? 'Room to fill' : 'Looking for a place'} · {priceLabel(me)} · {me.visible ? 'Visible to students' : 'Hidden'}
                  </Text>
                </View>
                <Text style={[type.caption, { color: colors.blue, fontWeight: '600' }]}>Edit</Text>
              </Row>
            </Card>
          ) : (
            <Card tone="navy" style={{ padding: space.xl }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="home" size={22} color={colors.lavender} />
              </View>
              <Text style={{ color: colors.white, fontSize: 22, fontWeight: '700', letterSpacing: -0.4, marginTop: space.lg }}>Find people you’d actually live with</Text>
              <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 15, lineHeight: 22, marginTop: space.sm }}>
                Tell us your budget, area and how you like to live. We’ll match you with other students and show you why.
              </Text>
              <Button label="Create your profile" icon="arrow-forward" variant="accent" style={{ alignSelf: 'flex-start', marginTop: space.xl }} onPress={() => router.push('/flatmates/setup')} />
            </Card>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl, marginTop: space.xl }}>
          {FILTERS.map((f) => (
            <Chip key={f} label={f === 'Saved' && s.savedFlatmates.length ? `Saved · ${s.savedFlatmates.length}` : f} active={filter === f} onPress={() => setFilter(f)} />
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: space.xl, gap: space.md, marginTop: space.lg }}>
          {list.map(({ l, m }, i) => (
            <FadeIn key={l.id} delay={i * 40}>
              <ListingCard listing={l} match={m} saved={s.savedFlatmates.includes(l.id)} />
            </FadeIn>
          ))}
          {!list.length && (
            <Empty
              icon={filter === 'Saved' ? 'bookmark-outline' : 'home-outline'}
              title={filter === 'Saved' ? 'Nothing saved yet' : 'No one here yet'}
              body={filter === 'Saved' ? 'Tap the bookmark on anyone you’d like to come back to.' : 'When students post a listing it appears here. Make yours so others can find you too.'}
            />
          )}
        </View>

        <SafetyCard />
      </ScrollView>
    </View>
  );
}

function ListingCard({ listing: l, match: m, saved }: { listing: FlatmateListing; match?: Match; saved: boolean }) {
  const s = useApp();
  const p = personById(s, l.personId);
  const mutual = mutualFriends(s, l.personId);
  return (
    <Card onPress={() => router.push({ pathname: '/flatmates/[id]', params: { id: l.id } })} style={{ padding: space.xl }}>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <Avatar name={p.name} color={p.color} size={48} photo={photoOf(s, p.id)} />
        <View style={{ flex: 1 }}>
          <Row gap={6}>
            <Text style={type.subheading} numberOfLines={1}>
              {p.name}
            </Text>
            {l.verified && <Ionicons name="checkmark-circle" size={15} color={colors.blue} accessibilityLabel="Verified student" />}
          </Row>
          <Text style={type.caption} numberOfLines={1}>
            {p.course} · {p.year}
          </Text>
          {mutual.length > 0 && (
            <Text style={[type.caption, { color: colors.lavenderInk, fontWeight: '600' }]} numberOfLines={1}>
              {mutualLabel(mutual)}
            </Text>
          )}
        </View>
        <Pressable onPress={() => actions.toggleSavedFlatmate(l.id)} hitSlop={12} accessibilityRole="button" accessibilityLabel={saved ? 'Remove from saved' : 'Save'}>
          <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={21} color={saved ? colors.lavenderInk : colors.textFaint} />
        </Pressable>
      </Row>

      <Row style={{ marginTop: space.lg, justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Tag
            label={l.kind === 'room' ? `${l.rooms === 1 ? 'Room' : `${l.rooms} rooms`} available` : 'Looking for a place'}
            color={l.kind === 'room' ? colors.success : colors.lavenderInk}
            bg={l.kind === 'room' ? colors.successSoft : colors.lavenderSoft}
          />
          <Text style={[type.title, { fontSize: 20, marginTop: space.md }]}>
            {priceLabel(l)}
            {l.kind === 'room' && <Text style={[type.caption, { fontSize: 14 }]}>{l.billsIncluded ? '  bills incl.' : '  + bills'}</Text>}
          </Text>
          <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={1}>
            {l.areas.join(', ')} · {moveInLabel(l.moveIn)}
          </Text>
        </View>
        {m && (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontSize: 22, fontWeight: '700', color: m.score >= 55 ? colors.blue : colors.textMuted, letterSpacing: -0.4 }}>{m.score}%</Text>
            <Text style={[type.caption, { fontSize: 13 }]}>match</Text>
          </View>
        )}
      </Row>

      {m && m.good.length > 0 && (
        <Row gap={6} style={{ marginTop: space.lg, flexWrap: 'wrap' }}>
          {m.good.slice(0, 2).map((g) => (
            <View key={g} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: colors.blueSoft }}>
              <Ionicons name="checkmark" size={12} color={colors.blue} />
              <Text style={{ fontSize: 13, fontWeight: '600', color: colors.blue }}>{g}</Text>
            </View>
          ))}
        </Row>
      )}
      {!m && (
        <Text style={[type.body, { fontSize: 14, color: colors.textMuted, marginTop: space.md }]} numberOfLines={2}>
          {l.bio}
        </Text>
      )}
    </Card>
  );
}

function SafetyCard() {
  const tips = [
    'View in person, or on a live video call, before you pay anything.',
    'Your deposit must be protected in a government-approved scheme (DPS, mydeposits or TDS) within 30 days.',
    'Read the tenancy agreement and check who the landlord or agent is.',
    'Meet somewhere public first, and tell a friend where you’re going.',
  ];
  return (
    <View style={{ paddingHorizontal: space.xl, marginTop: space.xxl }}>
      <Card tone="lavender" style={{ padding: space.xl }}>
        <Row gap={space.sm}>
          <Ionicons name="shield-checkmark" size={18} color={colors.lavenderInk} />
          <Text style={type.subheading}>Staying safe</Text>
        </Row>
        <View style={{ gap: space.sm, marginTop: space.md }}>
          {tips.map((t) => (
            <Row key={t} gap={space.sm} style={{ alignItems: 'flex-start' }}>
              <Text style={[type.body, { fontSize: 14, color: colors.lavenderInk }]}>•</Text>
              <Text style={[type.body, { fontSize: 14, flex: 1, lineHeight: 21 }]}>{t}</Text>
            </Row>
          ))}
        </View>
      </Card>
    </View>
  );
}
