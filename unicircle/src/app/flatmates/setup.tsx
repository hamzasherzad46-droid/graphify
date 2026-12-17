import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Input, Row, Segmented, SheetHeader } from '@/components/ui';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { AREAS, FLATMATE_TAGS, TIDINESS } from '@/lib/flatmates';
import type { Guests, Lifestyle, Sleep, Vibe } from '@/data/types';
import { NOT_ALLOWED, notAllowed } from '@/lib/moderation';

const KINDS = ['I need a room', 'I have a room'] as const;

/** The 1st of each of the next 12 months: students usually pick a month, not a day. */
function nextMonths() {
  const d = new Date();
  return Array.from({ length: 12 }, (_, i) => new Date(d.getFullYear(), d.getMonth() + i + (d.getDate() > 20 ? 1 : 0), 1));
}

function Label({ children }: { children: string }) {
  return <Text style={[type.micro, { marginTop: space.xl, marginBottom: space.sm }]}>{children}</Text>;
}

export default function FlatmateSetup() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const existing = s.myFlatmate;
  const months = nextMonths();

  const [kind, setKind] = useState<'room' | 'seeking'>(existing?.kind ?? 'seeking');
  const [min, setMin] = useState(String(existing?.budgetMin ?? 120));
  const [max, setMax] = useState(String(existing?.budgetMax ?? 160));
  const [bills, setBills] = useState(existing?.billsIncluded ?? true);
  const [rooms, setRooms] = useState(existing?.rooms ?? 1);
  const [housemates, setHousemates] = useState(existing?.housemates ?? 3);
  const [areas, setAreas] = useState<string[]>(existing?.areas ?? ['Near campus']);
  const [moveIn, setMoveIn] = useState(existing?.moveIn ?? months[1].toISOString());
  const [tenancy, setTenancy] = useState(existing?.tenancyMonths ?? 12);
  const [life, setLife] = useState<Lifestyle>(
    existing?.lifestyle ?? { sleep: 'Flexible', vibe: 'Balanced', tidiness: 2, guests: 'Sometimes', smoker: false, pets: false },
  );
  const [tags, setTags] = useState<string[]>(existing?.tags ?? []);
  const [bio, setBio] = useState(existing?.bio ?? '');
  const [visible, setVisible] = useState(existing?.visible ?? true);

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const lo = parseInt(min, 10);
  const hi = kind === 'room' ? lo : parseInt(max, 10);
  const rude = notAllowed(bio);
  const valid = lo > 0 && hi >= lo && areas.length > 0 && !rude;

  // Opened from a link with no screen behind it, go to the flatmates list instead of nowhere.
  const close = () => (router.canGoBack() ? router.back() : router.replace('/flatmates'));

  const save = () => {
    if (!valid) return;
    actions.saveFlatmateProfile({
      kind,
      budgetMin: lo,
      budgetMax: hi,
      billsIncluded: kind === 'room' ? bills : undefined,
      rooms: kind === 'room' ? rooms : undefined,
      housemates: kind === 'room' ? housemates : undefined,
      areas,
      moveIn,
      tenancyMonths: tenancy,
      lifestyle: life,
      tags,
      bio: bio.trim(),
      visible,
    });
    showToast({ title: 'Flatmate profile saved', body: visible ? 'Students looking in your areas can now find you.' : 'It’s hidden. Turn it on when you’re ready.' });
    close();
  };

  const remove = () => {
    const go = () => {
      actions.removeFlatmateProfile();
      close();
    };
    if (Platform.OS === 'web') go();
    else
      Alert.alert('Delete flatmate profile?', 'Other students will no longer see it.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: go },
      ]);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={existing ? 'Your flatmate profile' : 'Create your profile'} onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        <Segmented options={[...KINDS]} value={kind === 'room' ? KINDS[1] : KINDS[0]} onChange={(v) => setKind(v === KINDS[1] ? 'room' : 'seeking')} />
        <Text style={[type.caption, { marginTop: space.sm }]}>
          {kind === 'room' ? 'You have a spare room in your house or flat and want someone to fill it.' : 'You need a room, or want to form a group and find a house together.'}
        </Text>

        <Label>{kind === 'room' ? 'Rent per week' : 'Budget per week'}</Label>
        {kind === 'room' ? (
          <Input value={min} onChangeText={(t) => setMin(t.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="£ per week" />
        ) : (
          <Row gap={space.md}>
            <View style={{ flex: 1 }}>
              <Input value={min} onChangeText={(t) => setMin(t.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="From £" />
            </View>
            <Text style={[type.caption, { marginBottom: space.md }]}>to</Text>
            <View style={{ flex: 1 }}>
              <Input value={max} onChangeText={(t) => setMax(t.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="Up to £" />
            </View>
          </Row>
        )}
        {kind === 'room' && (
          <>
            <Row gap={space.sm}>
              <Chip label="Bills included" active={bills} onPress={() => setBills(true)} />
              <Chip label="Bills extra" active={!bills} onPress={() => setBills(false)} />
            </Row>
            <Label>Rooms free</Label>
            <Row gap={space.sm}>
              {[1, 2, 3, 4].map((n) => (
                <Chip key={n} label={String(n)} active={rooms === n} onPress={() => setRooms(n)} />
              ))}
            </Row>
            <Label>People already living there</Label>
            <Row gap={space.sm}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Chip key={n} label={n === 5 ? '5+' : String(n)} active={housemates === n} onPress={() => setHousemates(n)} />
              ))}
            </Row>
          </>
        )}

        <Label>Areas</Label>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {AREAS.map((a) => (
            <Chip key={a} label={a} active={areas.includes(a)} onPress={() => setAreas(toggle(areas, a))} />
          ))}
        </Row>

        <Label>Move in</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {months.map((d) => {
            const iso = d.toISOString();
            const active = new Date(moveIn).getFullYear() === d.getFullYear() && new Date(moveIn).getMonth() === d.getMonth();
            return <Chip key={iso} label={d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })} active={active} onPress={() => setMoveIn(iso)} />;
          })}
        </ScrollView>

        <Label>Tenancy</Label>
        <Row gap={space.sm}>
          {[6, 9, 12].map((n) => (
            <Chip key={n} label={`${n} months`} active={tenancy === n} onPress={() => setTenancy(n)} />
          ))}
        </Row>

        <Text style={[type.heading, { marginTop: space.xxl }]}>How you live</Text>
        <Text style={[type.caption, { marginTop: 4 }]}>Be honest. It’s how we find people you’ll get on with.</Text>

        <Label>Sleep</Label>
        <Segmented<Sleep> options={['Early bird', 'Flexible', 'Night owl']} value={life.sleep} onChange={(v) => setLife({ ...life, sleep: v })} />
        <Label>Home vibe</Label>
        <Segmented<Vibe> options={['Quiet', 'Balanced', 'Social']} value={life.vibe} onChange={(v) => setLife({ ...life, vibe: v })} />
        <Label>Tidiness</Label>
        <Segmented
          options={[...TIDINESS]}
          value={TIDINESS[life.tidiness - 1]}
          onChange={(v) => setLife({ ...life, tidiness: (TIDINESS.indexOf(v) + 1) as 1 | 2 | 3 })}
        />
        <Label>Guests over</Label>
        <Segmented<Guests> options={['Rarely', 'Sometimes', 'Often']} value={life.guests} onChange={(v) => setLife({ ...life, guests: v })} />
        <Row gap={space.sm} style={{ marginTop: space.lg }}>
          <Chip label={life.smoker ? 'I smoke' : 'Non-smoker'} icon={life.smoker ? 'flame' : 'leaf-outline'} active={life.smoker} onPress={() => setLife({ ...life, smoker: !life.smoker })} />
          <Chip label={life.pets ? 'Pets welcome' : 'No pets'} icon="paw-outline" active={life.pets} onPress={() => setLife({ ...life, pets: !life.pets })} />
        </Row>

        <Label>You (pick a few)</Label>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {FLATMATE_TAGS.map((t) => (
            <Chip key={t} label={t} active={tags.includes(t)} onPress={() => setTags(toggle(tags, t))} />
          ))}
        </Row>

        <Label>About you</Label>
        <Input
          value={bio}
          onChangeText={setBio}
          multiline
          maxLength={400}
          placeholder={kind === 'room' ? 'Tell people about the house and who lives there…' : 'What are you like to live with? What are you looking for?'}
        />

        <Label>Visibility</Label>
        <Segmented options={['Visible to students', 'Hidden']} value={visible ? 'Visible to students' : 'Hidden'} onChange={(v) => setVisible(v !== 'Hidden')} />
        <Text style={[type.caption, { marginTop: space.sm }]}>Only students signed in to UniCircle can see your profile, and they can message you about it. Your exact address is never shown.</Text>

        <Button label={existing ? 'Save changes' : 'Find my matches'} disabled={!valid} style={{ marginTop: space.xxl }} onPress={save} />
        {!valid && <Text style={[type.caption, { textAlign: 'center', marginTop: space.sm, color: colors.danger }]}>{rude ? NOT_ALLOWED : 'Add a budget and at least one area.'}</Text>}
        {existing && <Button label="Delete flatmate profile" variant="danger" style={{ marginTop: space.md }} onPress={remove} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
