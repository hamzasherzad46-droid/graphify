import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BLIND_MAX_DAYS_AHEAD,
  MEET_VIBES,
  MEET_VIBE_LABELS,
  type BlindDateStateDto,
  type BlindJoinResultDto,
  type MeetVibe,
  type PlaceInput,
} from '@undo/shared';
import { del, errorMessage, fieldErrors, get, put } from '../../lib/api';
import { keys } from '../../lib/cache';
import { useMe } from '../../lib/session';
import { Button, Chip, ChipRow, Loading, Notice, Section, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { TIME_SLOTS, atSlot, dayLabel, formatTime, formatWhen, upcomingDays } from '../planner/format';
import { AreaPicker } from '../meet/AreaPicker';
import { radii, spacing, useColors } from '../../ui/theme';

const HOUR = 3_600_000;
const DAYS = BLIND_MAX_DAYS_AHEAD;
/** 23:59, the latest a window can end on the day chosen. */
const END_OF_DAY = 24 * 60 - 1;
/** The latest start that still leaves an hour. */
const LAST_FROM = 22 * 60 + 30;

export function BlindDateSection() {
  const c = useColors();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: keys.blindDate, queryFn: () => get<BlindDateStateDto>('/v1/blind-date') });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matched, setMatched] = useState<string | null>(null);
  const d = q.data;

  async function leave() {
    setBusy(true);
    setError(null);
    try {
      qc.setQueryData(keys.blindDate, await del<BlindDateStateDto>('/v1/blind-date/pool'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <Text muted>Pick a time window, an area and a vibe. We match you with someone who fits, with no photos shown.</Text>
        <Text variant="secondary" muted>
          • We suggest a public place to meet (from OpenStreetMap).{'\n'}• After the date, photos are revealed only if you both tap Reveal.
          {'\n'}• Share the details with someone you trust, with a check-in timer.
        </Text>
      </View>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <View style={{ gap: spacing.sm }}>
          <Notice tone="danger">{errorMessage(q.error)}</Notice>
          <Button label="Try again" kind="secondary" onPress={() => void q.refetch()} />
        </View>
      ) : d ? (
        <>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {matched ? (
            <Notice tone="success">You have a blind date. Open the chat for the time and a public place to meet.</Notice>
          ) : null}
          {d.dates.length ? (
            <Section title="Your blind dates">
              {d.dates.map((x) => (
                <Pressable
                  key={x.conversationId}
                  accessibilityRole="button"
                  accessibilityLabel={`Blind date with ${x.otherName}, ${formatWhen(x.startsAt)}, ${x.area}. Open chat`}
                  onPress={() => router.push(`/chat/${x.conversationId}`)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.md,
                    padding: spacing.md,
                    marginBottom: spacing.sm,
                    borderRadius: radii.card,
                    borderWidth: 1,
                    borderColor: c.accent,
                    backgroundColor: pressed ? c.surface : 'transparent',
                  })}
                  testID="blind-date-row"
                >
                  <Icon name={x.revealed ? 'heart' : 'eyeOff'} color={c.accent} />
                  <View style={{ flex: 1 }}>
                    <Text variant="title">{x.otherName}</Text>
                    <Text variant="secondary" muted>
                      {formatWhen(x.startsAt)} · {MEET_VIBE_LABELS[x.vibe]} · {x.area}
                    </Text>
                  </View>
                  <Icon name="forward" size={18} color={c.textSecondary} />
                </Pressable>
              ))}
            </Section>
          ) : null}
          {!d.verified ? (
            <Notice>
              Blind Date is for verified members only: people who’ve passed the ID and selfie check. It keeps everyone you could be
              matched with real.
            </Notice>
          ) : d.entry ? (
            <View style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.lg, gap: spacing.sm }} testID="blind-entry">
              <Text variant="overline" muted>
                You’re in the pool
              </Text>
              <Text variant="title">
                {formatWhen(d.entry.windowStart)} to {formatTime(new Date(d.entry.windowEnd))}
                {new Date(d.entry.windowEnd).toDateString() !== new Date(d.entry.windowStart).toDateString()
                  ? ` (${new Date(d.entry.windowEnd).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })})`
                  : ''}
              </Text>
              <Text muted>
                {MEET_VIBE_LABELS[d.entry.vibe]} · {d.entry.area}
              </Text>
              <Text variant="secondary" muted>
                We’ll tell you when someone fits. If nobody does in time, you leave the pool by yourself.
              </Text>
              <Button label="Leave the pool" kind="secondary" loading={busy} onPress={() => void leave()} testID="leave-pool" />
            </View>
          ) : (
            <JoinForm
              onJoined={(res) => {
                qc.setQueryData(keys.blindDate, res.state);
                if (res.matched && res.conversationId) {
                  setMatched(res.conversationId);
                  void qc.invalidateQueries({ queryKey: keys.conversations });
                }
              }}
            />
          )}
        </>
      ) : null}
    </View>
  );
}

function JoinForm({ onJoined }: { onJoined: (res: BlindJoinResultDto) => void }) {
  const c = useColors();
  const me = useMe();
  const days = upcomingDays(DAYS);
  const [day, setDay] = useState<number | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [vibe, setVibe] = useState<MeetVibe | null>(null);
  const [area, setArea] = useState<PlaceInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const chosen = day === null ? null : days[day]!;
  const nearMe = !!me.profile?.hasLocation;
  const now = Date.now();
  // A window starts later today or on a later day, gives at least an hour, and ends at least 2 hours from now.
  const fromSlots = TIME_SLOTS.filter((m) => m <= LAST_FROM && (!chosen || atSlot(chosen, m).getTime() > now));
  const toSlots = [...TIME_SLOTS, END_OF_DAY].filter(
    (m) => chosen && from !== null && m >= from + 60 && atSlot(chosen, m).getTime() >= now + 2 * HOUR,
  );

  async function join() {
    if (!chosen || from === null || to === null || !vibe || (!area && !nearMe)) {
      setFields({
        ...(!chosen || from === null || to === null ? { window: 'Choose a day and a time window' } : {}),
        ...(!vibe ? { vibe: 'Choose a vibe' } : {}),
        ...(!area && !nearMe ? { area: 'Choose an area' } : {}),
      });
      return;
    }
    setBusy(true);
    setError(null);
    setFields({});
    try {
      onJoined(
        await put<BlindJoinResultDto>('/v1/blind-date/pool', {
          windowStart: atSlot(chosen, from).toISOString(),
          windowEnd: atSlot(chosen, to).toISOString(),
          vibe,
          area,
        }),
      );
    } catch (err) {
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  const timeChip = (m: number) => formatTime(atSlot(days[0]!, m));
  return (
    <View style={{ gap: spacing.md }} testID="blind-join">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" muted>
          Day
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
          {days.map((d, i) =>
            atSlot(d, END_OF_DAY).getTime() >= now + 2 * HOUR && atSlot(d, LAST_FROM).getTime() > now ? (
              <Chip
                key={d.toISOString()}
                label={dayLabel(d)}
                selected={day === i}
                onPress={() => {
                  setDay(i);
                  setFrom(null);
                  setTo(null);
                }}
                testID={`blind-day-${i}`}
              />
            ) : null,
          )}
        </ScrollView>
        {chosen ? (
          <>
            <Text variant="caption" muted>
              From
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
              {fromSlots.map((m) => (
                <Chip
                  key={m}
                  label={timeChip(m)}
                  selected={from === m}
                  onPress={() => {
                    setFrom(m);
                    if (to !== null && to < m + 60) setTo(null);
                  }}
                  testID={`blind-from-${m}`}
                />
              ))}
            </ScrollView>
          </>
        ) : null}
        {chosen && from !== null ? (
          <>
            <Text variant="caption" muted>
              Until
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
              {toSlots.map((m) => (
                <Chip key={m} label={timeChip(m)} selected={to === m} onPress={() => setTo(m)} testID={`blind-to-${m}`} />
              ))}
            </ScrollView>
          </>
        ) : null}
        {fields.window || fields.windowEnd || fields.windowStart ? (
          <Text variant="caption" color={c.danger} accessibilityRole="alert">
            {fields.window ?? fields.windowEnd ?? fields.windowStart}
          </Text>
        ) : null}
      </View>
      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" muted>
          Vibe
        </Text>
        <ChipRow>
          {MEET_VIBES.map((v) => (
            <Chip key={v} label={MEET_VIBE_LABELS[v]} selected={vibe === v} onPress={() => setVibe(v)} testID={`blind-vibe-${v}`} />
          ))}
        </ChipRow>
        {fields.vibe ? (
          <Text variant="caption" color={c.danger}>
            {fields.vibe}
          </Text>
        ) : null}
      </View>
      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" muted>
          Area
        </Text>
        <AreaPicker value={area} onChange={setArea} error={fields.area} />
      </View>
      <Button label="Join the blind date pool" onPress={() => void join()} loading={busy} testID="join-pool" />
    </View>
  );
}
