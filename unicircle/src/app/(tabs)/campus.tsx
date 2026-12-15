import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Button, Card, Chip, FadeIn, ProgressBar, Row, Screen, Segmented, Tag } from '@/components/ui';
import { actions, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { fmtDate, fmtTime, relativeDay } from '@/lib/date';
import type { CampusEvent } from '@/data/types';

type Tab = 'Events' | 'Spaces' | 'Societies' | 'Info';
const CATS: (CampusEvent['category'] | 'All')[] = ['All', 'Social', 'Academic', 'Careers', 'Wellbeing', 'Sport', 'Society'];
const CAT_COLOR: Record<CampusEvent['category'], string> = {
  Social: '#C2569B',
  Academic: '#3D5BFF',
  Careers: '#1FA38A',
  Wellbeing: '#7B6CF6',
  Sport: '#E07A5F',
  Society: '#D4A72C',
};

export default function Campus() {
  const s = useApp();
  const [tab, setTab] = useState<Tab>('Events');
  return (
    <Screen title="Campus" subtitle={s.profile.university}>
      <FlatmatesEntry />
      <Segmented options={['Events', 'Spaces', 'Societies', 'Info'] as Tab[]} value={tab} onChange={setTab} style={{ marginHorizontal: space.xl }} />
      {tab === 'Events' && <Events />}
      {tab === 'Spaces' && <Spaces />}
      {tab === 'Societies' && <Societies />}
      {tab === 'Info' && <Info />}
    </Screen>
  );
}

function FlatmatesEntry() {
  const s = useApp();
  const rooms = s.flatmates.filter((l) => l.kind === 'room').length;
  return (
    <Card onPress={() => router.push('/flatmates')} style={{ marginHorizontal: space.xl, marginBottom: space.xl, padding: space.lg }}>
      <Row gap={space.md}>
        <View style={{ width: 48, height: 48, borderRadius: 15, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="home" size={22} color={colors.lavender} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={type.subheading}>Find flatmates</Text>
          <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={2}>
            {s.myFlatmate ? `${s.flatmates.length} students · ${rooms} rooms available` : 'Rooms and housemates matched to you'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={colors.textFaint} />
      </Row>
    </Card>
  );
}

function Events() {
  const s = useApp();
  const [cat, setCat] = useState<(typeof CATS)[number]>('All');
  const list = [...s.events].filter((e) => cat === 'All' || e.category === cat).sort((a, b) => a.date.localeCompare(b.date));
  return (
    <FadeIn>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl, marginTop: space.lg }}>
        {CATS.map((c) => (
          <Chip key={c} label={c} active={cat === c} onPress={() => setCat(c)} color={c !== 'All' ? CAT_COLOR[c] : undefined} />
        ))}
      </ScrollView>
      <View style={{ paddingHorizontal: space.xl, gap: space.lg, marginTop: space.xl }}>
        {list.map((e) => (
          <Card key={e.id} style={{ padding: space.xl }}>
            <Row gap={space.lg} style={{ alignItems: 'flex-start' }}>
              <View style={{ width: 48, alignItems: 'center', paddingTop: 2 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: CAT_COLOR[e.category], letterSpacing: 0.6 }}>{fmtDate(e.date).split(' ')[2]?.toUpperCase()}</Text>
                <Text style={{ fontSize: 26, fontWeight: '700', color: colors.ink, marginTop: 2 }}>{new Date(e.date).getDate()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[type.caption, { color: CAT_COLOR[e.category], fontWeight: '600' }]}>{e.category}</Text>
                <Text style={[type.subheading, { marginTop: 4 }]}>{e.title}</Text>
                <Text style={[type.caption, { marginTop: 6 }]}>
                  {relativeDay(e.date)} · {fmtTime(e.date)}
                </Text>
                <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={2}>
                  {e.place}
                </Text>
                <Text style={[type.body, { fontSize: 15, lineHeight: 23, color: colors.textMuted, marginTop: space.md }]}>{e.blurb}</Text>
                <Button
                  label={e.going ? 'Going' : 'I’m going'}
                  icon={e.going ? 'checkmark' : undefined}
                  small
                  variant={e.going ? 'secondary' : 'ghost'}
                  style={{ alignSelf: 'flex-start', marginTop: space.lg }}
                  onPress={() => actions.toggleGoing(e.id)}
                />
              </View>
            </Row>
          </Card>
        ))}
      </View>
    </FadeIn>
  );
}

function Spaces() {
  const s = useApp();
  const list = [...s.spaces].sort((a, b) => Number(b.saved) - Number(a.saved) || a.busyness - b.busyness);
  return (
    <FadeIn style={{ paddingHorizontal: space.xl, gap: space.lg, marginTop: space.xl }}>
      <Text style={type.caption}>Live occupancy estimates. Quietest spaces first.</Text>
      {list.map((sp) => {
        const tone = sp.busyness > 75 ? colors.danger : sp.busyness > 50 ? colors.warning : colors.success;
        return (
          <Card key={sp.id}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Text style={type.subheading}>{sp.name}</Text>
                <Text style={[type.caption, { marginTop: 2 }]}>
                  {sp.building} · {sp.hours}
                </Text>
              </View>
              <Pressable
                onPress={() => actions.toggleSpace(sp.id)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={sp.saved ? `Unsave ${sp.name}` : `Save ${sp.name}`}
                style={{ padding: 4 }}
              >
                <Ionicons name={sp.saved ? 'bookmark' : 'bookmark-outline'} size={22} color={sp.saved ? colors.lavenderInk : colors.textMuted} />
              </Pressable>
            </Row>
            <Row style={{ marginTop: space.lg }}>
              <View style={{ flex: 1 }}>
                <ProgressBar value={sp.busyness / 100} color={tone} track={colors.surfaceAlt} />
              </View>
              <Text style={[type.caption, { color: tone, fontWeight: '700', width: 82, textAlign: 'right' }]}>
                {sp.busyness > 75 ? 'Very busy' : sp.busyness > 50 ? 'Busy' : 'Quiet'}
              </Text>
            </Row>
            <Row gap={8} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
              {sp.features.map((f) => (
                <Tag key={f} label={f} color={colors.textMuted} bg={colors.surfaceAlt} />
              ))}
            </Row>
          </Card>
        );
      })}
    </FadeIn>
  );
}

function Societies() {
  const s = useApp();
  return (
    <FadeIn style={{ paddingHorizontal: space.xl, gap: space.lg, marginTop: space.xl }}>
      {s.societies.map((so) => (
        <Card key={so.id}>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <View
              style={{
                width: 46,
                height: 46,
                borderRadius: radius.md,
                backgroundColor: so.joined ? colors.navy : colors.lavenderSoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: '800', color: so.joined ? colors.lavender : colors.lavenderInk }}>{so.name[0]}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.subheading}>{so.name}</Text>
              <Text style={[type.caption, { marginTop: 2 }]}>{so.category}</Text>
              <Text style={[type.body, { fontSize: 15, lineHeight: 23, marginTop: space.sm }]}>{so.blurb}</Text>
              <Row gap={8} style={{ marginTop: space.md }}>
                <Ionicons name="calendar-outline" size={16} color={colors.blue} />
                <Text style={[type.caption, { color: colors.blue, fontWeight: '600', flexShrink: 1 }]}>{so.nextMeet}</Text>
              </Row>
              <Button
                label={so.joined ? 'Member' : 'Join'}
                icon={so.joined ? 'checkmark' : 'add'}
                small
                variant={so.joined ? 'secondary' : 'primary'}
                style={{ alignSelf: 'flex-start', marginTop: space.lg }}
                onPress={() => actions.toggleSociety(so.id)}
              />
            </View>
          </Row>
        </Card>
      ))}
    </FadeIn>
  );
}

function Info() {
  const s = useApp();
  return (
    <FadeIn style={{ paddingHorizontal: space.xl, gap: space.md, marginTop: space.xl }}>
      {s.info.map((i) => (
        <Card key={i.id} style={{ padding: space.lg }}>
          <Row gap={space.md}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={i.icon as never} size={20} color={colors.blue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{i.title}</Text>
              <Text style={[type.caption, { marginTop: 2 }]}>{i.detail}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={colors.textFaint} />
          </Row>
        </Card>
      ))}
      <Card tone="navy" style={{ marginTop: space.md, padding: space.xl }}>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <Ionicons name="heart" size={22} color={colors.lavender} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.white, fontWeight: '700', fontSize: 16 }}>Need to talk to someone?</Text>
            <Text style={{ color: 'rgba(255,255,255,0.78)', fontSize: 15, marginTop: 4, lineHeight: 22 }}>
              Text SHOUT to 85258 for free, 24/7 support, or call Samaritans on 116 123.
            </Text>
          </View>
        </Row>
      </Card>
    </FadeIn>
  );
}
