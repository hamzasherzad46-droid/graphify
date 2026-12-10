import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConnectionPersonDto, ConnectionsDto, ConnectResultDto } from '@undo/shared';
import { del, errorMessage, get, post } from '../lib/api';
import { keys } from '../lib/cache';
import { mediaUrl } from '../lib/config';
import { useRealtimeEvent } from '../lib/realtime';
import { useSession } from '../lib/session';
import { Button, Field, Header, Loading, Notice, Screen, Section, Text } from '../ui/components';
import { Icon } from '../ui/icons';
import { ConfirmSheet } from '../ui/Sheet';
import { goBack } from '../features/navigation';
import { radii, spacing, useColors } from '../ui/theme';

function sinceText(iso: string): string {
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

function SmallButton({ label, onPress, tone = 'secondary', disabled, testID }: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  testID?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: 40,
        paddingHorizontal: spacing.md,
        borderRadius: radii.pill,
        justifyContent: 'center',
        backgroundColor: tone === 'primary' ? c.primary : c.surface,
        borderWidth: tone === 'primary' ? 0 : 1,
        borderColor: c.border,
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      <Text variant="caption" color={tone === 'primary' ? c.onPrimary : tone === 'danger' ? c.danger : c.text}>
        {label}
      </Text>
    </Pressable>
  );
}

function PersonRow({ person, detail, children }: { person: ConnectionPersonDto; detail: string; children?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border }}>
      <Image
        source={person.thumbUrl ? { uri: mediaUrl(person.thumbUrl) } : undefined}
        style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.surface }}
        contentFit="cover"
        accessibilityIgnoresInvertColors
      />
      <View style={{ flex: 1 }}>
        <Text variant="title" numberOfLines={1}>
          {person.displayName}
        </Text>
        <Text variant="secondary" muted numberOfLines={1}>
          {detail}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>{children}</View>
    </View>
  );
}

export default function Connections() {
  const c = useColors();
  const { capabilities } = useSession();
  const qc = useQueryClient();
  const data = useQuery({ queryKey: keys.connections, queryFn: () => get<ConnectionsDto>('/v1/connections') });
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [removing, setRemoving] = useState<ConnectionPersonDto | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [shareFallback, setShareFallback] = useState(false);

  useRealtimeEvent((e) => {
    if (e.type === 'connections.changed') void qc.invalidateQueries({ queryKey: keys.connections });
  });

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: keys.connections });
    void qc.invalidateQueries({ queryKey: keys.mutuals });
  };

  async function send() {
    setSending(true);
    setNotice(null);
    try {
      const res = await post<ConnectResultDto>('/v1/connections', { code });
      setCode('');
      setNotice(
        res.status === 'connected'
          ? { tone: 'success', text: `You’re now connected with ${res.person.displayName}.` }
          : { tone: 'success', text: `Request sent to ${res.person.displayName}. You’ll be connected when they accept.` },
      );
      await refresh();
    } catch (err) {
      setNotice({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setSending(false);
    }
  }

  async function act(person: ConnectionPersonDto, action: 'accept' | 'remove', done: string) {
    setBusyId(person.userId);
    setNotice(null);
    try {
      if (action === 'accept') await post(`/v1/connections/${person.userId}/accept`);
      else await del(`/v1/connections/${person.userId}`);
      setNotice({ tone: 'success', text: done });
      await refresh();
    } catch (err) {
      setNotice({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusyId(null);
      setRemoving(null);
    }
  }

  async function share(d: ConnectionsDto) {
    try {
      await Share.share({ message: `Connect with me on UNDO: ${d.link} (my code is ${d.code})` });
    } catch {
      // Some browsers have no share sheet: show the link to copy instead.
      setShareFallback(true);
    }
  }

  async function resetCode() {
    setConfirmReset(false);
    try {
      await post('/v1/connections/code/reset');
      setNotice({ tone: 'info', text: 'You have a new code. The old code and link no longer work.' });
      await refresh();
    } catch (err) {
      setNotice({ tone: 'danger', text: errorMessage(err) });
    }
  }

  const d = data.data;
  return (
    <Screen>
      <Header title="Connections" onBack={() => goBack('/discover/mutuals')} />
      {!d ? (
        data.error ? <Notice tone="danger">{errorMessage(data.error)}</Notice> : <Loading />
      ) : (
        <>
          <Text muted style={{ marginBottom: spacing.lg }}>
            Connect with people you know. Mutuals then shows you people they know, and them people you know.
          </Text>
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

          <View style={{ backgroundColor: c.surface, borderRadius: radii.card, borderWidth: 1, borderColor: c.border, padding: spacing.lg, gap: spacing.sm, marginBottom: spacing.xl }}>
            <Text variant="overline" muted>
              Your code
            </Text>
            <Text variant="displayM" selectable testID="my-code" style={{ letterSpacing: 2 }}>
              {d.code}
            </Text>
            <Text variant="secondary" muted>
              Give it only to people you know. Anyone with it can send you a request; nothing happens until you accept.
            </Text>
            <Button label="Share your code" icon="share" kind="secondary" onPress={() => share(d)} />
            {shareFallback ? (
              <Text variant="secondary" selectable>
                Copy this link: {d.link}
              </Text>
            ) : null}
            <Button label="Get a new code" kind="ghost" onPress={() => setConfirmReset(true)} />
          </View>

          <Section title="Add someone you know">
            <Field
              label="Their code"
              value={code}
              onChangeText={(v) => setCode(v.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="ABCD-EF23"
              maxLength={12}
              testID="connect-code"
            />
            <Button label="Send request" onPress={send} loading={sending} disabled={code.replace(/[\s-]/g, '').length !== 8} testID="send-connect" />
          </Section>

          {d.incoming.length ? (
            <Section title={`Requests for you (${d.incoming.length})`}>
              {d.incoming.map((p) => (
                <PersonRow key={p.userId} person={p} detail={p.city ?? `Asked ${sinceText(p.since)}`}>
                  <SmallButton
                    label="Accept"
                    tone="primary"
                    disabled={busyId === p.userId}
                    onPress={() => act(p, 'accept', `You’re now connected with ${p.displayName}.`)}
                    testID={`accept-${p.userId}`}
                  />
                  <SmallButton label="Decline" disabled={busyId === p.userId} onPress={() => act(p, 'remove', 'Request declined.')} />
                </PersonRow>
              ))}
            </Section>
          ) : null}

          {capabilities?.features.matchmaker && d.connections.length >= 2 ? (
            <Button label="Introduce two friends" icon="people" kind="secondary" onPress={() => router.push('/introduce')} style={{ marginBottom: spacing.lg }} />
          ) : null}
          <Section title={`Your connections (${d.connections.length})`}>
            {d.connections.length === 0 ? (
              <Text muted>No connections yet. Share your code, or add someone’s.</Text>
            ) : (
              d.connections.map((p) => (
                <PersonRow key={p.userId} person={p} detail={`Connected ${sinceText(p.since)}`}>
                  <SmallButton label="Remove" tone="danger" disabled={busyId === p.userId} onPress={() => setRemoving(p)} />
                </PersonRow>
              ))
            )}
          </Section>

          {d.outgoing.length ? (
            <Section title="Waiting for an answer">
              {d.outgoing.map((p) => (
                <PersonRow key={p.userId} person={p} detail={`Sent ${sinceText(p.since)}`}>
                  <SmallButton label="Cancel" disabled={busyId === p.userId} onPress={() => act(p, 'remove', 'Request cancelled.')} />
                </PersonRow>
              ))}
            </Section>
          ) : null}

          <Pressable
            accessibilityRole="link"
            onPress={() => router.push('/settings/privacy')}
            style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', marginTop: spacing.md }}
          >
            <Icon name="shield" size={20} color={c.textSecondary} />
            <Text variant="secondary" muted style={{ flex: 1 }}>
              Your connections are never shown on your profile. To stay out of other people’s Mutuals, turn off “Show me as a
              mutual connection” in Privacy.
            </Text>
          </Pressable>
        </>
      )}

      <ConfirmSheet
        visible={!!removing}
        title={`Remove ${removing?.displayName ?? ''}?`}
        message="You’ll stop seeing people through each other in Mutuals. They aren’t told, but they won’t see you in their connections."
        confirmLabel="Remove"
        danger
        busy={!!busyId}
        onConfirm={() => removing && act(removing, 'remove', `${removing.displayName} is no longer a connection.`)}
        onCancel={() => setRemoving(null)}
      />
      <ConfirmSheet
        visible={confirmReset}
        title="Get a new code?"
        message="Your current code and link will stop working. Your connections stay."
        confirmLabel="Get a new code"
        onConfirm={resetCode}
        onCancel={() => setConfirmReset(false)}
      />
    </Screen>
  );
}
