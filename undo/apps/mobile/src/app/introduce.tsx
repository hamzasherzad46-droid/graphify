import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { INTRO_NOTE_MAX, MEET_VIBES, MEET_VIBE_LABELS, type ConnectionsDto, type IntrosDto, type MeetVibe, type PlaceInput } from '@undo/shared';
import { errorMessage, fieldErrors, get, post } from '../lib/api';
import { keys } from '../lib/cache';
import { useSession } from '../lib/session';
import { Button, Checkbox, Chip, ChipRow, Field, Header, Loading, Notice, Screen, Section, Text, ToggleRow } from '../ui/components';
import { goBack } from '../features/navigation';
import { AreaPicker } from '../features/meet/AreaPicker';
import { WhenPicker, whenOf } from '../features/meet/WhenPicker';
import { spacing } from '../ui/theme';

const BLIND_DAYS = 14;

/** Matchmaker: pick two of your connections, say why they'd click, and optionally set up a blind date. */
export default function Introduce() {
  const qc = useQueryClient();
  const { capabilities } = useSession();
  const connections = useQuery({ queryKey: keys.connections, queryFn: () => get<ConnectionsDto>('/v1/connections') });
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [blind, setBlind] = useState(false);
  const [day, setDay] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [vibe, setVibe] = useState<MeetVibe | null>(null);
  const [area, setArea] = useState<PlaceInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const canBlind = !!capabilities?.features.blindDate && !!capabilities.features.placeSearch;
  const people = connections.data?.connections ?? [];

  function toggle(userId: string, on: boolean) {
    setPicked((p) => (on ? [...p.filter((x) => x !== userId), userId].slice(-2) : p.filter((x) => x !== userId)));
  }

  async function submit() {
    const startsAt = blind ? whenOf(BLIND_DAYS, day, slot) : null;
    if (blind && (!startsAt || !vibe || !area)) {
      setFields({
        ...(!startsAt ? { startsAt: 'Choose a day and time' } : {}),
        ...(!vibe ? { vibe: 'Choose a vibe' } : {}),
        ...(!area ? { area: 'Search for the area' } : {}),
      });
      return;
    }
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const res = await post<IntrosDto>('/v1/intros', {
        userA: picked[0],
        userB: picked[1],
        note: note.trim(),
        blind: blind ? { startsAt: startsAt!.toISOString(), vibe, area } : null,
      });
      qc.setQueryData(keys.intros, res);
      router.replace('/intros');
    } catch (err) {
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <Button
          label="Introduce them"
          onPress={() => void submit()}
          loading={busy}
          disabled={picked.length !== 2 || !note.trim()}
          testID="send-intro"
        />
      }
    >
      <Header title="Introduce two friends" onBack={() => goBack('/intros')} />
      <Text muted style={{ marginBottom: spacing.md }}>
        They each get your intro and say yes or no privately. If both say yes, they match. Nobody is told about a no.
      </Text>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Section title={`Choose two connections${picked.length ? ` (${picked.length} of 2)` : ''}`}>
        {connections.isLoading ? (
          <Loading />
        ) : connections.error ? (
          <Notice tone="danger">{errorMessage(connections.error)}</Notice>
        ) : people.length < 2 ? (
          <>
            <Text muted style={{ marginBottom: spacing.sm }}>
              You need at least two connections to introduce. Connect with people you know first.
            </Text>
            <Button label="Connections" kind="secondary" onPress={() => router.push('/connections')} />
          </>
        ) : (
          people.map((p) => (
            <Checkbox
              key={p.userId}
              label={p.displayName}
              detail={p.city ?? undefined}
              checked={picked.includes(p.userId)}
              onChange={(on) => toggle(p.userId, on)}
              testID={`pick-${p.userId}`}
            />
          ))
        )}
      </Section>
      <Field
        label="Why would they click?"
        value={note}
        onChangeText={setNote}
        placeholder="You both love live music and terrible puns."
        multiline
        maxLength={INTRO_NOTE_MAX}
        error={fields.note}
        hint={`Both of them see this. ${note.length}/${INTRO_NOTE_MAX}. No links.`}
        style={{ minHeight: 96, textAlignVertical: 'top' }}
        testID="intro-note"
      />
      {canBlind ? (
        <Section title="Blind date">
          <ToggleRow
            label="Set it up as a blind date"
            description="No photos until after the date, and only if they both choose to reveal. They both need to be verified. We suggest a public place."
            value={blind}
            onChange={setBlind}
          />
          {blind ? (
            <View style={{ gap: spacing.md }}>
              <WhenPicker days={BLIND_DAYS} day={day} slot={slot} onDay={setDay} onSlot={setSlot} minLeadMs={3 * 3_600_000} error={fields.startsAt ?? fields['blind.startsAt']} testID="intro-when" />
              <Text variant="caption" muted>
                At least 3 hours from now, so they have time to answer.
              </Text>
              <View style={{ gap: spacing.xs }}>
                <Text variant="caption" muted>
                  Vibe
                </Text>
                <ChipRow>
                  {MEET_VIBES.map((v) => (
                    <Chip key={v} label={MEET_VIBE_LABELS[v]} selected={vibe === v} onPress={() => setVibe(v)} testID={`intro-vibe-${v}`} />
                  ))}
                </ChipRow>
                {fields.vibe ? <Text variant="caption" muted>{fields.vibe}</Text> : null}
              </View>
              <View style={{ gap: spacing.xs }}>
                <Text variant="caption" muted>
                  Area
                </Text>
                <AreaPicker value={area} onChange={setArea} allowNearMe={false} error={fields.area} />
              </View>
            </View>
          ) : null}
        </Section>
      ) : null}
    </Screen>
  );
}
