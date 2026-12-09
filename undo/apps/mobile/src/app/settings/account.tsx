import { useState } from 'react';
import { Platform, Share } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { PREMIUM_TIER_NAMES, type PremiumStateDto } from '@undo/shared';
import { errorMessage, del, get } from '../../lib/api';
import { keys } from '../../lib/cache';
import { useMe, useSession } from '../../lib/session';
import { Button, Field, Header, Notice, Screen, Section, Text } from '../../ui/components';
import { ConfirmSheet } from '../../ui/Sheet';
import { goBack } from '../../features/navigation';
import { spacing } from '../../ui/theme';

export default function Account() {
  const me = useMe();
  const { signOut } = useSession();
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [confirmEverywhere, setConfirmEverywhere] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const premium = useQuery({ queryKey: keys.premium, queryFn: () => get<PremiumStateDto>('/v1/premium') });
  const paying = premium.data?.status.active && premium.data.status.source === 'subscription' && premium.data.status.renews;
  const plan = premium.data?.status.tier ? PREMIUM_TIER_NAMES[premium.data.status.tier] : 'UNDO+';

  async function exportData() {
    setExporting(true);
    setExportMessage(null);
    try {
      const data = await get<unknown>('/v1/me/export');
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'undo-data-export.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setExportMessage({ tone: 'success', text: 'Your data has been downloaded as undo-data-export.json.' });
      } else {
        await Share.share({ title: 'UNDO data export', message: json });
        setExportMessage({ tone: 'success', text: 'Your data export is ready to save or send.' });
      }
    } catch (err) {
      setExportMessage({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setExporting(false);
    }
  }

  async function deleteAccount() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await del('/v1/me', { password });
      await signOut({ skipServer: true });
    } catch (err) {
      setDeleteError(errorMessage(err));
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Screen>
      <Header title="Account and data" onBack={() => goBack()} />

      <Section title="Signed in as">
        <Text>{me.user.email}</Text>
      </Section>

      <Section title="Your data">
        <Text muted style={{ marginBottom: spacing.md }}>
          Download a copy of everything UNDO holds about you: account details, profile, photos list, preferences, matches,
          messages you sent, reports you made and any moderation actions about you.
        </Text>
        {exportMessage ? <Notice tone={exportMessage.tone}>{exportMessage.text}</Notice> : null}
        <Button label="Download my data" kind="secondary" loading={exporting} onPress={exportData} />
      </Section>

      <Section title="Sessions">
        <Text muted style={{ marginBottom: spacing.md }}>
          Signs you out on every device, including this one.
        </Text>
        <Button label="Sign out everywhere" kind="secondary" onPress={() => setConfirmEverywhere(true)} />
      </Section>

      <Section title="Delete account">
        <Text muted style={{ marginBottom: spacing.md }}>
          Deletion is immediate and permanent. Your profile, photos, matches and messages are removed for everyone. If someone
          reported you, the evidence copied into that report is kept for safety and legal reasons.
        </Text>
        {paying ? (
          <Notice tone="warning">
            You have an {plan} subscription. Deleting your account cancels it first, straight away, so you won’t be charged again.
          </Notice>
        ) : null}
        {deleteError ? <Notice tone="danger">{deleteError}</Notice> : null}
        <Field
          label="Your password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          testID="delete-password"
        />
        <Button
          label="Delete my account"
          kind="destructive"
          disabled={!password}
          onPress={() => setConfirmDelete(true)}
          testID="delete-account"
        />
      </Section>

      <ConfirmSheet
        visible={confirmEverywhere}
        title="Sign out everywhere?"
        message="You’ll need to sign in again on every device."
        confirmLabel="Sign out everywhere"
        onCancel={() => setConfirmEverywhere(false)}
        onConfirm={() => void signOut({ everywhere: true })}
      />
      <ConfirmSheet
        visible={confirmDelete}
        title="Delete your account?"
        message={
          paying
            ? `This can’t be undone. Your ${plan} subscription is cancelled first, and your matches will lose your conversations with them.`
            : 'This can’t be undone. Your matches will lose your conversations with them.'
        }
        confirmLabel="Delete permanently"
        danger
        busy={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={deleteAccount}
      />
    </Screen>
  );
}
