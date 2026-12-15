import { Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Card, Group, IconButton, ListItem, Ring, Row, SheetHeader, Tag } from '@/components/ui';
import { actions, personById, useApp, photoOf } from '@/store';
import { MutualFriends, openPerson } from '@/components/people';
import { colors, space, type } from '@/lib/theme';
import { fmtDate, timeAgo } from '@/lib/date';
import { matchScore, matchTone, priceLabel, TIDINESS } from '@/lib/flatmates';

export default function FlatmateDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const l = s.flatmates.find((x) => x.id === id);
  if (!l) return null;
  const p = personById(s, l.personId);
  const first = p.name.split(' ')[0];
  const m = s.myFlatmate ? matchScore(s.myFlatmate, l) : undefined;
  const saved = s.savedFlatmates.includes(l.id);

  const message = () => {
    const thread = actions.threadWith(l.personId);
    router.push({ pathname: '/chat/[id]', params: { id: thread } });
  };
  const report = () => {
    const msg = 'Thanks. Our team will review this listing within 24 hours.';
    if (Platform.OS === 'web') window.alert(msg);
    else Alert.alert('Report listing', msg);
  };

  const details = [
    { icon: 'cash-outline', title: l.kind === 'room' ? 'Rent' : 'Budget', value: `${priceLabel(l)}${l.kind === 'room' ? (l.billsIncluded ? ', bills included' : ' + bills') : ''}` },
    { icon: 'location-outline', title: 'Area', value: l.areas.join(', ') },
    { icon: 'calendar-outline', title: 'Move in', value: fmtDate(l.moveIn) },
    { icon: 'document-text-outline', title: 'Tenancy', value: `${l.tenancyMonths} months` },
    ...(l.kind === 'room' ? [{ icon: 'people-outline', title: 'Household', value: `${l.housemates} living there · ${l.rooms} free` }] : []),
  ] as const;

  const life = [
    { icon: l.lifestyle.sleep === 'Night owl' ? 'moon-outline' : 'sunny-outline', title: 'Sleep', value: l.lifestyle.sleep },
    { icon: 'chatbubbles-outline', title: 'Home vibe', value: l.lifestyle.vibe },
    { icon: 'sparkles-outline', title: 'Tidiness', value: TIDINESS[l.lifestyle.tidiness - 1] },
    { icon: 'person-add-outline', title: 'Guests', value: l.lifestyle.guests },
    { icon: 'flame-outline', title: 'Smoking', value: l.lifestyle.smoker ? 'Smoker' : 'Non-smoker' },
    { icon: 'paw-outline', title: 'Pets', value: l.lifestyle.pets ? 'Has or wants pets' : 'No pets' },
  ] as const;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader
        title=""
        onClose={() => router.back()}
        closeIcon="chevron-back"
        right={<IconButton icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Remove from saved' : 'Save'} onPress={() => actions.toggleSavedFlatmate(l.id)} />}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 120 }} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'center', paddingHorizontal: space.xl }}>
          <Pressable onPress={() => openPerson(l.personId)} accessibilityRole="button" accessibilityLabel={`${p.name}'s profile`} style={{ alignItems: 'center' }}>
            <Avatar name={p.name} color={p.color} size={84} photo={photoOf(s, p.id)} />
            <Text style={[type.title, { marginTop: space.md }]}>{p.name}</Text>
            <Text style={[type.caption, { marginTop: 2 }]}>
              {p.course} · {p.year}
            </Text>
          </Pressable>
          <Row gap={6} style={{ marginTop: space.md }}>
            {l.verified ? (
              <Tag label="Verified student" color={colors.blue} bg={colors.blueSoft} />
            ) : (
              <Tag label="Not yet verified" color={colors.warning} bg={colors.warningSoft} />
            )}
            <Tag
              label={l.kind === 'room' ? 'Has a room' : 'Looking for a place'}
              color={l.kind === 'room' ? colors.success : colors.lavenderInk}
              bg={l.kind === 'room' ? colors.successSoft : colors.lavenderSoft}
            />
          </Row>
          <View style={{ marginTop: space.md }}>
            <MutualFriends id={l.personId} center />
          </View>
        </View>

        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          {m ? (
            <Card style={{ padding: space.xl }}>
              <Row gap={space.lg}>
                <Ring value={m.score / 100} size={64} label={`${m.score}%`} />
                <View style={{ flex: 1 }}>
                  <Text style={type.heading}>{matchTone(m.score)}</Text>
                  <Text style={type.caption}>Based on budget, area, dates and lifestyle</Text>
                </View>
              </Row>
              <View style={{ gap: space.sm, marginTop: space.lg }}>
                {m.good.map((g) => (
                  <Row key={g} gap={space.sm}>
                    <Ionicons name="checkmark-circle" size={17} color={colors.success} />
                    <Text style={[type.body, { fontSize: 14, flex: 1 }]}>{g}</Text>
                  </Row>
                ))}
                {m.clashes.map((c) => (
                  <Row key={c} gap={space.sm}>
                    <Ionicons name="alert-circle" size={17} color={colors.warning} />
                    <Text style={[type.body, { fontSize: 14, flex: 1 }]}>{c}</Text>
                  </Row>
                ))}
              </View>
            </Card>
          ) : (
            <Card tone="lavender" onPress={() => router.push('/flatmates/setup')}>
              <Row gap={space.md}>
                <Ionicons name="sparkles" size={20} color={colors.lavenderInk} />
                <Text style={[type.bodyStrong, { flex: 1 }]}>Create your profile to see how well you’d match with {first}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.lavenderInk} />
              </Row>
            </Card>
          )}
        </View>

        <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.sm }]}>About {first}</Text>
        <View style={{ paddingHorizontal: space.xl }}>
          <Text style={type.body}>{l.bio}</Text>
          <Row gap={6} style={{ flexWrap: 'wrap', marginTop: space.md }}>
            {l.tags.map((t) => (
              <Tag key={t} label={t} color={colors.textMuted} bg={colors.surfaceAlt} />
            ))}
          </Row>
        </View>

        <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.sm }]}>{l.kind === 'room' ? 'The room' : 'Looking for'}</Text>
        <Group>
          {details.map((d) => (
            <ListItem key={d.title} title={d.value} subtitle={d.title} left={<Ionicons name={d.icon as never} size={19} color={colors.textMuted} />} />
          ))}
        </Group>

        <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.sm }]}>How {first} lives</Text>
        <Group>
          {life.map((d) => (
            <ListItem key={d.title} title={d.value} subtitle={d.title} left={<Ionicons name={d.icon as never} size={19} color={colors.textMuted} />} />
          ))}
        </Group>

        <Text style={[type.caption, { textAlign: 'center', marginTop: space.xl }]}>Posted {timeAgo(l.postedAt)}</Text>
        <Text onPress={report} style={[type.caption, { textAlign: 'center', marginTop: space.sm, color: colors.danger }]}>
          Report this listing
        </Text>
      </ScrollView>

      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingHorizontal: space.xl,
          paddingTop: space.md,
          paddingBottom: Math.max(insets.bottom, space.lg),
          backgroundColor: colors.bg,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <Row gap={space.sm}>
          <Button label="Profile" icon="person-outline" variant="ghost" style={{ flex: 1, paddingHorizontal: space.md }} onPress={() => openPerson(l.personId)} />
          <Button label={`Message ${first}`} icon="chatbubble-ellipses" style={{ flex: 1.7, paddingHorizontal: space.md }} onPress={message} />
        </Row>
      </View>
    </View>
  );
}
