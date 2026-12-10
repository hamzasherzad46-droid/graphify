import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MEET_VIBE_LABELS, type IntroDto, type IntrosDto, type PersonCardDto } from '@undo/shared';
import { del, errorMessage, get, post } from '../lib/api';
import { keys } from '../lib/cache';
import { useSession } from '../lib/session';
import { Button, Header, Loading, Notice, Screen, Section, Text } from '../ui/components';
import { Icon } from '../ui/icons';
import { Sheet } from '../ui/Sheet';
import { PersonCard } from '../features/PersonCard';
import { goBack } from '../features/navigation';
import { Avatar } from '../features/meet/Avatar';
import { formatWhen } from '../features/planner/format';
import { radii, spacing, useColors } from '../ui/theme';

export default function Intros() {
  const qc = useQueryClient();
  const { capabilities } = useSession();
  const q = useQuery({ queryKey: keys.intros, queryFn: () => get<IntrosDto>('/v1/intros') });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<PersonCardDto | null>(null);
  const d = q.data;

  async function act(key: string, fn: () => Promise<IntrosDto>) {
    setBusy(key);
    setError(null);
    try {
      qc.setQueryData(keys.intros, await fn());
      void qc.invalidateQueries({ queryKey: keys.conversations });
    } catch (err) {
      setError(errorMessage(err));
      void q.refetch();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Header title="Intros" onBack={() => goBack('/chats')} />
      <Text muted style={{ marginBottom: spacing.md }}>
        A friend who knows two people can introduce them. You each say yes or no privately: a no is never shown to anyone.
      </Text>
      {capabilities?.features.matchmaker ? (
        <Button label="Introduce two friends" icon="people" kind="secondary" onPress={() => router.push('/introduce')} style={{ marginBottom: spacing.lg }} testID="introduce" />
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {!d ? (
        q.error ? <Notice tone="danger">{errorMessage(q.error)}</Notice> : <Loading />
      ) : (
        <>
          {!d.allowIntros ? (
            <Pressable accessibilityRole="link" onPress={() => router.push('/settings/privacy')}>
              <Notice>Friends can’t introduce you at the moment. Turn on “Friends can introduce me” in Privacy.</Notice>
            </Pressable>
          ) : null}
          <Section title="For you">
            {d.received.length === 0 ? (
              <Text muted>No intros yet. When a friend introduces you to someone, it shows here.</Text>
            ) : (
              d.received.map((i) => (
                <Received
                  key={i.id}
                  intro={i}
                  busy={busy}
                  onView={() => i.other && setViewing(i.other)}
                  onAnswer={(answer) => void act(`${answer}-${i.id}`, () => post<IntrosDto>(`/v1/intros/${i.id}/answer`, { answer }))}
                />
              ))
            )}
          </Section>
          <Section title="You introduced">
            {d.sent.length === 0 ? (
              <Text muted>Know two people who’d click? Introduce them.</Text>
            ) : (
              d.sent.map((i) => <Sent key={i.id} intro={i} busy={busy === `withdraw-${i.id}`} onWithdraw={() => void act(`withdraw-${i.id}`, () => del<IntrosDto>(`/v1/intros/${i.id}`))} />)
            )}
          </Section>
        </>
      )}
      <Sheet visible={!!viewing} onClose={() => setViewing(null)}>
        {viewing ? <PersonCard person={viewing} /> : null}
      </Sheet>
    </Screen>
  );
}

function BlindLine({ intro }: { intro: IntroDto }) {
  const c = useColors();
  if (!intro.blind) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <Icon name="eyeOff" size={16} color={c.accent} />
      <Text variant="secondary" style={{ flex: 1 }}>
        Blind date: {formatWhen(intro.blind.startsAt)} · {MEET_VIBE_LABELS[intro.blind.vibe]} · {intro.blind.area}
      </Text>
    </View>
  );
}

function Received({ intro, busy, onView, onAnswer }: { intro: IntroDto; busy: string | null; onView: () => void; onAnswer: (a: 'accept' | 'decline') => void }) {
  const c = useColors();
  const other = intro.other;
  return (
    <View style={{ gap: spacing.sm, padding: spacing.md, marginBottom: spacing.sm, borderRadius: radii.card, borderWidth: 1, borderColor: intro.state === 'waiting_for_you' ? c.accent : c.border }} testID="intro-received">
      <Text variant="caption" muted>
        {intro.matchmaker?.displayName ?? 'A friend'} introduced you
      </Text>
      {other ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${other.displayName}, ${other.age}. View profile`}
          onPress={onView}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, opacity: pressed ? 0.7 : 1 })}
        >
          <Avatar uri={other.photos[0]?.thumbUrl} size={56} hidden={!!other.photosHidden} />
          <View style={{ flex: 1 }}>
            <Text variant="title">
              {other.displayName}, {other.age}
            </Text>
            <Text variant="secondary" muted>
              {other.city}
              {other.distanceKm !== null ? ` · ${other.distanceKm} km` : ''}
            </Text>
          </View>
          <Icon name="forward" size={18} color={c.textSecondary} />
        </Pressable>
      ) : null}
      <Text>“{intro.note}”</Text>
      <BlindLine intro={intro} />
      {intro.state === 'waiting_for_you' ? (
        <>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button label="Yes, I’m in" style={{ flex: 1 }} loading={busy === `accept-${intro.id}`} onPress={() => onAnswer('accept')} testID={`intro-accept-${intro.id}`} />
            <Button label="No thanks" kind="secondary" style={{ flex: 1 }} loading={busy === `decline-${intro.id}`} onPress={() => onAnswer('decline')} testID={`intro-decline-${intro.id}`} />
          </View>
          <Text variant="caption" muted>
            Your answer is private. If you say no, nobody is told. Answer by {formatWhen(intro.expiresAt)}.
          </Text>
        </>
      ) : intro.state === 'waiting' ? (
        <Text variant="secondary" muted>
          You said yes. If {other?.displayName ?? 'they'} says yes too, you’ll match.
        </Text>
      ) : intro.state === 'matched' && intro.conversationId ? (
        <Button label="It’s a match: open the chat" kind="accent" onPress={() => router.push(`/chat/${intro.conversationId}`)} />
      ) : (
        <Text variant="secondary" muted>
          This intro has ended.
        </Text>
      )}
    </View>
  );
}

function Sent({ intro, busy, onWithdraw }: { intro: IntroDto; busy: boolean; onWithdraw: () => void }) {
  const c = useColors();
  const [a, b] = intro.people ?? [];
  return (
    <View style={{ gap: spacing.xs, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border }} testID="intro-sent">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Avatar uri={a?.thumbUrl} size={36} />
        <Avatar uri={b?.thumbUrl} size={36} />
        <Text variant="title" style={{ flex: 1 }} numberOfLines={2}>
          {a?.displayName ?? 'Someone'} and {b?.displayName ?? 'someone'}
        </Text>
      </View>
      <BlindLine intro={intro} />
      <Text variant="secondary" color={intro.state === 'matched' ? c.success : c.textSecondary}>
        {intro.state === 'matched' ? 'They both said yes.' : intro.state === 'waiting' ? `Waiting for answers until ${formatWhen(intro.expiresAt)}.` : 'Ended.'}
      </Text>
      {intro.state === 'waiting' ? <Button label="Withdraw" kind="ghost" loading={busy} onPress={onWithdraw} style={{ alignSelf: 'flex-start', minHeight: 40 }} /> : null}
    </View>
  );
}
