import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SafetyDto } from '@undo/shared';
import { del, errorMessage, fieldErrors, get, put } from '../../lib/api';
import { keys } from '../../lib/cache';
import { Button, Field, Header, Loading, Notice, Screen, Section, Text } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { formatWhen } from '../../features/planner/format';
import { radii, spacing, useColors } from '../../ui/theme';

const STATUS: Record<string, string> = {
  active: 'Timer running',
  ok: 'You checked in',
  alerted: 'Your contact was emailed',
  stopped: 'Stopped',
};

/** The person who gets your date details and check-in alerts, and your recent check-ins. */
export default function SafetyContact() {
  const c = useColors();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: keys.safety, queryFn: () => get<SafetyDto>('/v1/safety') });
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const d = q.data;

  useEffect(() => {
    if (d?.contact) {
      setName(d.contact.name);
      setEmail(d.contact.email);
    }
  }, [d?.contact]);

  async function save() {
    setBusy(true);
    setNotice(null);
    setFields({});
    try {
      qc.setQueryData(keys.safety, await put<SafetyDto>('/v1/safety/contact', { name, email }));
      setNotice({ tone: 'success', text: 'Saved. They aren’t told until you share a date with them.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: errorMessage(err) });
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setNotice(null);
    try {
      qc.setQueryData(keys.safety, await del<SafetyDto>('/v1/safety/contact'));
      setName('');
      setEmail('');
      setNotice({ tone: 'success', text: 'Removed.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Trusted contact" onBack={() => goBack()} />
      <Text muted style={{ marginBottom: spacing.lg }}>
        Someone you trust, like a friend or family member. On a blind date or a Right Now meet, you can send them who you’re meeting, where
        and when, with a check-in time. If you don’t check in, or you tap “Check on me”, we email them.
      </Text>
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      {!d ? (
        q.error ? <Notice tone="danger">{errorMessage(q.error)}</Notice> : <Loading />
      ) : (
        <>
          <Field label="Their name" value={name} onChangeText={setName} maxLength={60} error={fields.name} testID="contact-name" />
          <Field
            label="Their email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={254}
            error={fields.email}
            hint="Emails come from UNDO and say you chose them as your trusted contact."
            testID="contact-email"
          />
          <Button label="Save" onPress={() => void save()} loading={busy} disabled={!name.trim() || !email.trim()} testID="save-contact" />
          {d.contact ? <Button label="Remove" kind="danger" onPress={() => void remove()} disabled={busy} style={{ marginTop: spacing.sm }} /> : null}
          <Text variant="caption" muted style={{ marginTop: spacing.md, marginBottom: spacing.xl }}>
            Only add someone who’s happy to hear from UNDO about you. We only email them when you share a meet, and their details are
            deleted when you remove them or delete your account.
          </Text>
          {d.checkIns.length ? (
            <Section title="Recent check-ins">
              {d.checkIns.map((ci) => (
                <View key={ci.id} style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, marginBottom: spacing.sm, gap: 2 }}>
                  <Text variant="title">{ci.title}</Text>
                  <Text variant="secondary" muted>
                    {STATUS[ci.status]} · check in by {formatWhen(ci.checkInAt)} · shared with {ci.contactName}
                  </Text>
                </View>
              ))}
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  );
}
