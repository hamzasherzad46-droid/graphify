import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  RIGHT_NOW_INTENTS,
  RIGHT_NOW_INTENT_LABELS,
  RIGHT_NOW_MAX_HOURS,
  RIGHT_NOW_MIN_HOURS,
  RIGHT_NOW_RADIUS_KM,
  type PersonCardDto,
  type RightNowIntent,
  type RightNowMatchResultDto,
  type RightNowStateDto,
} from '@undo/shared';
import { errorMessage, get, post, put, del } from '../../lib/api';
import { keys } from '../../lib/cache';
import { useMe } from '../../lib/session';
import { Button, Chip, ChipRow, Loading, Notice, Segmented, Text } from '../../ui/components';
import { Sheet } from '../../ui/Sheet';
import { PersonCard } from '../../features/PersonCard';
import { Avatar } from '../../features/meet/Avatar';
import { formatTime } from '../../features/planner/format';
import { radii, spacing, useColors } from '../../ui/theme';

/** Available now, for 1 to 4 hours, for one thing. Both say yes, and it ends by itself. */
export default function RightNow() {
  const c = useColors();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: keys.rightNow,
    queryFn: () => get<RightNowStateDto>('/v1/right-now'),
    // While available, people come and go: check again every minute.
    refetchInterval: (query) => (query.state.data?.mine ? 60_000 : false),
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<PersonCardDto | null>(null);
  const d = q.data;
  // Someone who already asked you is listed once, under "Want to meet you".
  const askedMe = new Set((d?.incoming ?? []).map((r) => r.from.userId));
  const nearby = (d?.people ?? []).filter((p) => !askedMe.has(p.userId));

  async function run(key: string, fn: () => Promise<RightNowStateDto | RightNowMatchResultDto>) {
    setBusy(key);
    setError(null);
    try {
      const res = await fn();
      if ('matched' in res) {
        if (res.matched && res.conversationId) {
          void qc.invalidateQueries({ queryKey: keys.conversations });
          void qc.invalidateQueries({ queryKey: keys.rightNow });
          router.push(`/chat/${res.conversationId}`);
          return;
        }
        await qc.invalidateQueries({ queryKey: keys.rightNow });
      } else {
        qc.setQueryData(keys.rightNow, res);
      }
    } catch (err) {
      setError(errorMessage(err));
      void qc.invalidateQueries({ queryKey: keys.rightNow });
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xl, gap: spacing.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        >
          <Text variant="displayM" accessibilityRole="header">
            Right Now
          </Text>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {q.isLoading ? (
            <Loading />
          ) : q.error ? (
            <View style={{ gap: spacing.sm }}>
              <Notice tone="danger">{errorMessage(q.error)}</Notice>
              <Button label="Try again" kind="secondary" onPress={() => void q.refetch()} />
            </View>
          ) : !d ? null : !d.verified ? (
            <>
              <Text muted>Free in the next few hours? Say so, see who nearby is free for the same thing, and meet if you both say yes.</Text>
              <Notice>Right Now is for verified members only: people who’ve passed the ID and selfie check.</Notice>
            </>
          ) : !d.mine ? (
            <GoAvailable state={d} busy={busy === 'on'} onGo={(body) => void run('on', () => put<RightNowStateDto>('/v1/right-now', body))} />
          ) : (
            <>
              <View style={{ backgroundColor: c.primary, borderRadius: radii.card, padding: spacing.lg, gap: spacing.sm }} testID="right-now-on">
                <Text variant="overline" color={c.onPrimary}>
                  You’re available
                </Text>
                <Text variant="displayS" color={c.onPrimary}>
                  {RIGHT_NOW_INTENT_LABELS[d.mine.intent]} until {formatTime(new Date(d.mine.endsAt))}
                </Text>
                <Text variant="secondary" color={c.onPrimary}>
                  People nearby who are free for the same thing can see you and ask to meet. It ends by itself.
                </Text>
                <Button label="Stop" kind="secondary" loading={busy === 'off'} onPress={() => void run('off', () => del<RightNowStateDto>('/v1/right-now'))} testID="right-now-off" />
              </View>

              {d.incoming.length ? (
                <View style={{ gap: spacing.sm }}>
                  <Text variant="overline" muted>
                    Want to meet you
                  </Text>
                  {d.incoming.map((r) => (
                    <View key={r.from.userId} style={{ gap: spacing.sm, padding: spacing.md, borderRadius: radii.card, borderWidth: 1, borderColor: c.accent }}>
                      <PersonLine person={r.from} onPress={() => setViewing(r.from)} detail={`Asked you for ${RIGHT_NOW_INTENT_LABELS[r.intent].toLowerCase()}`} />
                      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                        <Button
                          label="Let’s meet"
                          style={{ flex: 1 }}
                          loading={busy === `yes-${r.from.userId}`}
                          onPress={() => void run(`yes-${r.from.userId}`, () => post<RightNowMatchResultDto>(`/v1/right-now/requests/${r.from.userId}/answer`, { answer: 'accept' }))}
                          testID={`rn-accept-${r.from.userId}`}
                        />
                        <Button
                          label="No thanks"
                          kind="secondary"
                          style={{ flex: 1 }}
                          loading={busy === `no-${r.from.userId}`}
                          onPress={() => void run(`no-${r.from.userId}`, () => post<RightNowMatchResultDto>(`/v1/right-now/requests/${r.from.userId}/answer`, { answer: 'decline' }))}
                        />
                      </View>
                    </View>
                  ))}
                  <Text variant="caption" muted>
                    They’re never told if you say no.
                  </Text>
                </View>
              ) : null}

              <View style={{ gap: spacing.sm }}>
                <Text variant="overline" muted>
                  Nearby, free for {RIGHT_NOW_INTENT_LABELS[d.mine.intent].toLowerCase()}
                </Text>
                {nearby.length === 0 ? (
                  <Text muted>
                    {d.incoming.length ? 'Nobody else' : 'Nobody'} within {RIGHT_NOW_RADIUS_KM} km is free for this right now. We’ll keep looking
                    while you’re available: pull down to check again.
                  </Text>
                ) : (
                  nearby.map((p) => (
                    <View key={p.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, borderBottomWidth: 1, borderBottomColor: c.border }}>
                      <View style={{ flex: 1 }}>
                        <PersonLine person={p} onPress={() => setViewing(p)} detail={`Free until ${formatTime(new Date(p.endsAt))}`} />
                      </View>
                      {p.requested ? (
                        <Text variant="caption" muted>
                          Asked
                        </Text>
                      ) : (
                        <Button
                          label="Ask"
                          kind="accent"
                          style={{ minHeight: 40, paddingHorizontal: spacing.md }}
                          loading={busy === `ask-${p.userId}`}
                          onPress={() => void run(`ask-${p.userId}`, () => post<RightNowMatchResultDto>('/v1/right-now/requests', { userId: p.userId }))}
                          testID={`rn-ask-${p.userId}`}
                        />
                      )}
                    </View>
                  ))
                )}
              </View>
              <Text variant="caption" muted>
                When you both say yes, you match and we suggest a public place between you. Share the details with someone you trust from the
                chat.
              </Text>
            </>
          )}
        </ScrollView>
      </View>
      <Sheet visible={!!viewing} onClose={() => setViewing(null)}>
        {viewing ? <PersonCard person={viewing} /> : null}
      </Sheet>
    </SafeAreaView>
  );
}

function PersonLine({ person, detail, onPress }: { person: PersonCardDto; detail: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${person.displayName}, ${person.age}. ${detail}. View profile`}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, opacity: pressed ? 0.7 : 1 })}
    >
      <Avatar uri={person.photos[0]?.thumbUrl} size={52} />
      <View style={{ flex: 1 }}>
        <Text variant="title" numberOfLines={1}>
          {person.displayName}, {person.age}
        </Text>
        <Text variant="secondary" muted numberOfLines={1}>
          {person.distanceKm !== null ? `${person.distanceKm} km · ` : ''}
          {detail}
        </Text>
      </View>
    </Pressable>
  );
}

function GoAvailable({
  state,
  busy,
  onGo,
}: {
  state: RightNowStateDto;
  busy: boolean;
  onGo: (body: { intent: RightNowIntent; hours: number; location?: { lat: number; lng: number } }) => void;
}) {
  const c = useColors();
  const me = useMe();
  const hasProfileLocation = !!me.profile?.hasLocation;
  const [intent, setIntent] = useState<RightNowIntent | null>(null);
  const [hours, setHours] = useState('2');
  const [where, setWhere] = useState<'profile' | 'here'>(hasProfileLocation ? 'profile' : 'here');
  const [locError, setLocError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  async function go() {
    if (!intent) return;
    setLocError(null);
    if (where === 'profile') {
      onGo({ intent, hours: Number(hours) });
      return;
    }
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setLocError(hasProfileLocation ? 'Location permission wasn’t given. Use your profile location instead.' : 'Location permission wasn’t given.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      onGo({ intent, hours: Number(hours), location: { lat: pos.coords.latitude, lng: pos.coords.longitude } });
    } catch {
      setLocError('Your location couldn’t be found. Try again, or use your profile location.');
    } finally {
      setLocating(false);
    }
  }

  const hourOptions = Array.from({ length: RIGHT_NOW_MAX_HOURS - RIGHT_NOW_MIN_HOURS + 1 }, (_, i) => String(RIGHT_NOW_MIN_HOURS + i));
  return (
    <View style={{ gap: spacing.md }}>
      <Text muted>Free in the next few hours? Say what for. You’ll see people nearby who are free for the same thing, and meet if you both say yes.</Text>
      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" muted>
          I’m up for
        </Text>
        <ChipRow>
          {RIGHT_NOW_INTENTS.filter((i) => i !== 'casual' || state.casualAllowed).map((i) => (
            <Chip key={i} label={RIGHT_NOW_INTENT_LABELS[i]} selected={intent === i} onPress={() => setIntent(i)} testID={`rn-intent-${i}`} />
          ))}
        </ChipRow>
        {!state.casualAllowed ? (
          <Text variant="caption" muted>
            Casual is only for people with the Casual tag on their profile.
          </Text>
        ) : null}
      </View>
      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" muted>
          For the next
        </Text>
        <Segmented label="Hours" options={hourOptions.map((h) => ({ value: h, label: `${h} h` }))} value={hours} onChange={setHours} testID="rn-hours" />
      </View>
      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" muted>
          Near
        </Text>
        <ChipRow>
          {hasProfileLocation ? <Chip label="My profile location" selected={where === 'profile'} onPress={() => setWhere('profile')} /> : null}
          <Chip label="Where I am now" selected={where === 'here'} onPress={() => setWhere('here')} testID="rn-here" />
        </ChipRow>
        <Text variant="caption" muted>
          Rounded to about 1 km before it’s saved, and deleted when Right Now ends.
        </Text>
        {locError ? (
          <Text variant="caption" color={c.danger} accessibilityRole="alert">
            {locError}
          </Text>
        ) : null}
      </View>
      <Button label="I’m available" icon="bolt" onPress={() => void go()} loading={busy || locating} disabled={!intent} testID="rn-go" />
    </View>
  );
}
