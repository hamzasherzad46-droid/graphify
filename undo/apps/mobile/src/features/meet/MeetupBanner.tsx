import { useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MEET_VIBE_LABELS,
  RIGHT_NOW_INTENT_LABELS,
  type CheckInDto,
  type MeetupDto,
  type MeetVibe,
  type RightNowIntent,
  type SafetyDto,
} from '@undo/shared';
import { errorMessage, get, post } from '../../lib/api';
import { keys } from '../../lib/cache';
import { Button, Chip, ChipRow, Notice, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { formatTime, formatWhen } from '../planner/format';
import { OsmCredit } from './AreaPicker';
import { spacing, useColors } from '../../ui/theme';

function what(m: MeetupDto): string {
  return m.kind === 'blind_date'
    ? `Blind date · ${MEET_VIBE_LABELS[m.vibe as MeetVibe] ?? m.vibe}`
    : `Right Now · ${RIGHT_NOW_INTENT_LABELS[m.vibe as RightNowIntent] ?? m.vibe}`;
}

/** The blind date or Right Now meet at the top of a chat: when, a public place, safety and reveal. */
export function MeetupBanner({ conversationId, otherName }: { conversationId: string; otherName: string }) {
  const c = useColors();
  const q = useQuery({
    queryKey: keys.meetup(conversationId),
    queryFn: () => get<MeetupDto | null>(`/v1/conversations/${conversationId}/meetup`),
    // While a venue is still being looked for, look again shortly.
    refetchInterval: (query) => (query.state.data?.venueStatus === 'pending' ? 15_000 : false),
  });
  const [open, setOpen] = useState(false);
  const m = q.data;
  if (!m) return null;
  const reveal = m.reveal;
  const line = reveal?.revealed
    ? 'Photos revealed'
    : reveal?.open && !reveal.mine
      ? 'Tap to reveal photos'
      : m.checkIn?.status === 'active'
        ? `Check in by ${formatTime(new Date(m.checkIn.checkInAt))}`
        : m.venue
          ? `${m.venue.name} · ${formatWhen(m.startsAt)}`
          : formatWhen(m.startsAt);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${what(m)}. ${line}. Details, safety and reveal`}
        onPress={() => setOpen(true)}
        testID="meetup-banner"
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          backgroundColor: c.surface,
          borderBottomWidth: 1,
          borderBottomColor: c.border,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Icon name={m.kind === 'blind_date' ? 'eyeOff' : 'bolt'} size={20} color={c.accent} />
        <View style={{ flex: 1 }}>
          <Text variant="caption" muted numberOfLines={1}>
            {what(m)}
          </Text>
          <Text variant="secondary" numberOfLines={1}>
            {line}
          </Text>
        </View>
        <Icon name="forward" size={16} color={c.textSecondary} />
      </Pressable>
      <MeetupSheet meetup={m} conversationId={conversationId} otherName={otherName} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

function MeetupSheet({
  meetup: m,
  conversationId,
  otherName,
  visible,
  onClose,
}: {
  meetup: MeetupDto;
  conversationId: string;
  otherName: string;
  visible: boolean;
  onClose: () => void;
}) {
  const c = useColors();
  const qc = useQueryClient();
  const safety = useQuery({ queryKey: keys.safety, queryFn: () => get<SafetyDto>('/v1/safety'), enabled: visible });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [checkInHours, setCheckInHours] = useState<number | null>(null);

  async function act(key: string, fn: () => Promise<MeetupDto | CheckInDto>) {
    setBusy(key);
    setError(null);
    try {
      const res = await fn();
      if ('kind' in res) qc.setQueryData(keys.meetup(conversationId), res);
      else qc.setQueryData<MeetupDto | null>(keys.meetup(conversationId), (old) => (old ? { ...old, checkIn: res } : old));
      void qc.invalidateQueries({ queryKey: keys.safety });
      void qc.invalidateQueries({ queryKey: keys.conversations });
      setSharing(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const start = new Date(m.startsAt).getTime();
  // Check in a while after it starts (or from now, for Right Now, which starts straight away).
  const base = Math.max(Date.now(), start);
  const choices = [1, 2, 3, 4].map((h) => ({ h, at: new Date(base + h * 3_600_000) })).filter((x) => x.at.getTime() <= Date.now() + 12 * 3_600_000);
  const contact = safety.data?.contact ?? null;
  const ci = m.checkIn;
  const timeZone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return undefined;
    }
  })();

  return (
    <Sheet visible={visible} onClose={onClose} title={m.kind === 'blind_date' ? 'Your blind date' : 'Meeting now'}>
      <View style={{ gap: spacing.md }}>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <View style={{ gap: spacing.xxs }}>
          <Text variant="title">{what(m)}</Text>
          <Text muted>
            {m.kind === 'blind_date' ? formatWhen(m.startsAt) : `Since ${formatTime(new Date(m.startsAt))}`} · {m.area}
          </Text>
          {m.introducedBy ? <Text variant="secondary" muted>Set up by {m.introducedBy}</Text> : null}
        </View>

        <View style={{ gap: spacing.xxs }}>
          <Text variant="overline" muted>
            A public place to meet
          </Text>
          {m.venue ? (
            <>
              <Text variant="title">{m.venue.name}</Text>
              <Text variant="secondary" muted>
                {[m.venue.kind, m.venue.address].filter(Boolean).join(' · ')}
              </Text>
              <Button label="Open the map" icon="map" kind="secondary" onPress={() => void Linking.openURL(m.venue!.mapUrl)} style={{ marginTop: spacing.xs }} />
              <Text variant="caption" muted>
                A suggestion, not a booking. Check it’s open, and pick another busy public place if you prefer.
              </Text>
              <OsmCredit text="Map data © OpenStreetMap contributors (ODbL)" />
            </>
          ) : m.venueStatus === 'pending' ? (
            <Text muted>Finding a public place near {m.area}…</Text>
          ) : (
            <Text muted>We couldn’t find a suitable public place nearby. Agree on a busy café or bar you both know.</Text>
          )}
        </View>

        {m.reveal ? (
          <View style={{ gap: spacing.xs }}>
            <Text variant="overline" muted>
              Photos
            </Text>
            {m.reveal.revealed ? (
              <Text>You both revealed: photos are showing.</Text>
            ) : m.reveal.mine ? (
              <Text muted>You chose to reveal. {otherName}’s photos show if they choose to as well; they aren’t told unless they do.</Text>
            ) : m.reveal.open ? (
              <>
                <Text muted>Liked meeting? Reveal your photos. They show only if {otherName} reveals too.</Text>
                <Button label="Reveal my photos" kind="accent" loading={busy === 'reveal'} onPress={() => void act('reveal', () => post<MeetupDto>(`/v1/conversations/${conversationId}/meetup/reveal`))} testID="reveal" />
              </>
            ) : (
              <Text muted>From {formatWhen(m.reveal.opensAt)}, after the date, you can each choose to reveal photos. They show only if you both do.</Text>
            )}
          </View>
        ) : null}

        <View style={{ gap: spacing.xs }}>
          <Text variant="overline" muted>
            Safety
          </Text>
          {ci && (ci.status === 'active' || ci.status === 'alerted') ? (
            <>
              <Text>
                {ci.status === 'alerted'
                  ? `You didn’t check in by ${formatTime(new Date(ci.checkInAt))}, so we emailed ${ci.contactName}.`
                  : `${ci.contactName} has the details. Check in by ${formatTime(new Date(ci.checkInAt))}, or we’ll email them.`}
              </Text>
              {ci.checkOnMeAt ? <Text variant="secondary" muted>You asked {ci.contactName} to check on you at {formatTime(new Date(ci.checkOnMeAt))}.</Text> : null}
              <Button label="I’m OK" loading={busy === 'ok'} onPress={() => void act('ok', () => post<CheckInDto>(`/v1/safety/check-ins/${ci.id}/ok`))} testID="check-in-ok" />
              {ci.status === 'active' ? (
                <Button label="Give me 30 more minutes" kind="secondary" loading={busy === 'extend'} onPress={() => void act('extend', () => post<CheckInDto>(`/v1/safety/check-ins/${ci.id}/extend`, { minutes: 30 }))} />
              ) : null}
              <Button
                label="Check on me"
                kind="destructive"
                loading={busy === 'help'}
                onPress={() => void act('help', () => post<CheckInDto>(`/v1/safety/check-ins/${ci.id}/check-on-me`))}
                accessibilityHint={`Emails ${ci.contactName} straight away to call or message you`}
                testID="check-on-me"
              />
              <Button label="Stop sharing" kind="ghost" loading={busy === 'stop'} onPress={() => void act('stop', () => post<CheckInDto>(`/v1/safety/check-ins/${ci.id}/stop`))} />
            </>
          ) : ci?.status === 'ok' ? (
            <Text muted>You checked in. {ci.contactName} was told you’re OK.</Text>
          ) : !contact ? (
            <>
              <Text muted>Add someone you trust, and you can send them who you’re meeting, where and when, with a check-in timer.</Text>
              <Button
                label="Add a trusted contact"
                kind="secondary"
                onPress={() => {
                  onClose();
                  router.push('/settings/safety-contact');
                }}
              />
            </>
          ) : sharing && choices.length === 0 ? (
            <Text muted>You can share this from 12 hours before you meet.</Text>
          ) : sharing ? (
            <>
              <Text muted>
                We’ll email {contact.name} who you’re meeting ({otherName}), where and when, with a safety link. If you don’t check in by the time you
                choose, we email them again.
              </Text>
              <Text variant="caption" muted>
                Check in by
              </Text>
              <ChipRow>
                {choices.map((x) => (
                  <Chip key={x.h} label={formatTime(x.at)} selected={checkInHours === x.h} onPress={() => setCheckInHours(x.h)} testID={`check-in-${x.h}`} />
                ))}
              </ChipRow>
              <Button
                label={`Share with ${contact.name}`}
                disabled={checkInHours === null}
                loading={busy === 'share'}
                onPress={() =>
                  void act('share', () =>
                    post<MeetupDto>(`/v1/conversations/${conversationId}/meetup/share`, {
                      checkInAt: new Date(base + checkInHours! * 3_600_000).toISOString(),
                      ...(timeZone ? { timeZone } : {}),
                    }),
                  )
                }
                testID="share-confirm"
              />
            </>
          ) : (
            <>
              {ci?.status === 'stopped' ? <Text variant="secondary" muted>You stopped sharing.</Text> : null}
              <Button label={`Share with ${contact.name}`} icon="shield" kind="secondary" onPress={() => setSharing(true)} testID="share-meetup" />
            </>
          )}
          {m.emergencyNumber ? (
            <Text variant="secondary" muted>
              In an emergency, call {m.emergencyNumber}.
            </Text>
          ) : (
            <Text variant="secondary" muted>
              In an emergency, call your local emergency number.
            </Text>
          )}
          {m.emergencyNumber && Platform.OS !== 'web' ? (
            <Button label={`Call ${m.emergencyNumber}`} kind="ghost" onPress={() => void Linking.openURL(`tel:${m.emergencyNumber}`)} />
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}
