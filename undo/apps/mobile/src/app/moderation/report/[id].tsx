import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReportDetailDto } from '@undo/shared';
import { errorMessage, fieldErrors, get, post } from '../../../lib/api';
import { mediaUrl } from '../../../lib/config';
import { Button, Chip, ChipRow, Field, Header, Loading, Notice, Screen, Section, Text } from '../../../ui/components';
import { ConfirmSheet } from '../../../ui/Sheet';
import { goBack } from '../../../features/navigation';
import { VoicePlayer } from '../../../features/voice/VoicePlayer';
import { categoryLabel, formatDateTime, PRIORITY_LABELS } from '../../../features/moderation';
import { radii, spacing, useColors } from '../../../ui/theme';

type Action = 'dismiss' | 'warn' | 'suspend' | 'ban';
const ACTIONS: Array<{ value: Action; label: string; description: string }> = [
  { value: 'dismiss', label: 'Dismiss', description: 'No rule was broken. The reporter is told the report was reviewed.' },
  { value: 'warn', label: 'Warn', description: 'Emails the member a warning with your reason.' },
  { value: 'suspend', label: 'Suspend', description: 'Pauses discovery and messaging for the chosen number of days.' },
  { value: 'ban', label: 'Ban', description: 'Closes the account, ends every match and blocks the email from signing up again.' },
];
const SUSPEND_DAYS = [1, 3, 7, 14, 30];

export default function ReportDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const qc = useQueryClient();
  const report = useQuery({ queryKey: ['admin', 'report', id], queryFn: () => get<ReportDetailDto>(`/v1/admin/reports/${id}`) });
  const [action, setAction] = useState<Action | null>(null);
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unbanReason, setUnbanReason] = useState('');
  const [unbanResult, setUnbanResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function resolve() {
    if (!action) return;
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await post(`/v1/admin/reports/${id}/resolve`, { action, reason, ...(action === 'suspend' ? { suspendDays: days } : {}) });
      setConfirming(false);
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (err) {
      setConfirming(false);
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  async function unban(userId: string) {
    setBusy(true);
    setUnbanResult(null);
    try {
      await post(`/v1/admin/users/${userId}/unban`, { reason: unbanReason });
      setUnbanReason('');
      setUnbanResult({ ok: true, text: 'The account is active again.' });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (err) {
      setUnbanResult({ ok: false, text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  const r = report.data;

  return (
    <Screen>
      <Header title="Report" onBack={() => goBack('/moderation')} />
      {report.isLoading ? (
        <Loading />
      ) : report.error || !r ? (
        <Notice tone="danger">{errorMessage(report.error)}</Notice>
      ) : (
        <>
          <Text variant="overline" color={r.priority <= 2 ? c.danger : c.textSecondary}>
            {PRIORITY_LABELS[r.priority]} · {r.status}
          </Text>
          <Text variant="displayS" style={{ marginBottom: spacing.xs }}>
            {categoryLabel(r.category)}
          </Text>
          <Text variant="secondary" muted style={{ marginBottom: spacing.lg }}>
            Reported {formatDateTime(r.createdAt)} from {r.context}
            {r.reporterId ? '' : ' · reporter has since deleted their account'}
          </Text>

          {r.details ? (
            <Section title="Reporter’s words">
              <Text>{r.details}</Text>
            </Section>
          ) : null}

          <Section title="Reported account">
            <Text variant="title">{r.reportedUser.displayName ?? r.snapshot.displayName ?? 'Deleted account'}</Text>
            <Text variant="secondary" muted>
              {r.reportedUser.email ?? 'Account deleted'}
              {r.reportedUser.status ? ` · ${r.reportedUser.status}` : ''}
            </Text>
            {r.reportedUserId ? (
              <Button
                label="Open account and history"
                kind="ghost"
                onPress={() => router.push(`/moderation/user/${r.reportedUserId}`)}
                style={{ alignSelf: 'flex-start', marginTop: spacing.xs }}
              />
            ) : null}
          </Section>

          <Section title="Profile at the time of the report">
            {r.snapshot.photos.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm }}>
                {r.snapshot.photos.map((p) => (
                  <Image
                    key={p.url}
                    source={{ uri: mediaUrl(p.url) }}
                    style={{ width: 96, height: 120, borderRadius: 10, backgroundColor: c.surface }}
                    contentFit="cover"
                  />
                ))}
              </View>
            ) : null}
            <Text variant="title">{r.snapshot.displayName ?? 'No profile'}</Text>
            {r.snapshot.city ? (
              <Text variant="secondary" muted>
                {r.snapshot.city}
              </Text>
            ) : null}
            {r.snapshot.bio ? <Text style={{ marginTop: spacing.xs }}>{r.snapshot.bio}</Text> : null}
            {r.snapshot.prompts.map((p) => (
              <View key={p.question} style={{ marginTop: spacing.sm }}>
                <Text variant="caption" muted>
                  {p.question}
                </Text>
                <Text>{p.answer}</Text>
              </View>
            ))}
            {r.snapshot.songs.length ? (
              <View style={{ marginTop: spacing.sm }}>
                <Text variant="caption" muted>
                  Soundtrack
                </Text>
                {r.snapshot.songs.map((line, i) => (
                  <Text key={i}>{line}</Text>
                ))}
              </View>
            ) : null}
          </Section>

          <Section title={r.messages.some((m) => m.plan || m.spark) ? `Messages, plans and Spark (${r.messages.length})` : `Messages (${r.messages.length})`}>
            {r.messages.length ? (
              r.messages.map((m) => (
                <View
                  key={m.id}
                  style={{
                    alignSelf: m.fromReporter ? 'flex-end' : 'flex-start',
                    maxWidth: '85%',
                    backgroundColor: m.fromReporter ? c.surface : 'transparent',
                    borderWidth: 1,
                    borderColor: c.border,
                    borderRadius: radii.card,
                    padding: spacing.sm,
                    marginBottom: spacing.xs,
                  }}
                >
                  <Text variant="caption" muted>
                    {m.fromReporter ? 'Reporter' : 'Reported account'} · {m.plan ? 'Plan · ' : m.spark ? 'Spark · ' : ''}{formatDateTime(m.createdAt)}
                  </Text>
                  {m.imageUrl ? (
                    <Image
                      source={{ uri: mediaUrl(m.imageUrl) }}
                      style={{ width: 200, aspectRatio: 4 / 5, borderRadius: radii.card, backgroundColor: c.surface }}
                      contentFit="contain"
                      accessibilityLabel="Photo sent in the conversation (a copy kept as evidence)"
                    />
                  ) : m.audioUrl ? (
                    <VoicePlayer url={m.audioUrl} testID="evidence-voice" />
                  ) : m.body ? (
                    <Text>{m.body}</Text>
                  ) : (
                    <Text muted>Photo or voice message (no copy kept)</Text>
                  )}
                </View>
              ))
            ) : (
              <Text muted>No messages between them.</Text>
            )}
          </Section>

          {r.priorActions.length ? (
            <Section title="Earlier actions on this account">
              {r.priorActions.map((a, i) => (
                <Text key={`${a.createdAt}-${i}`} variant="secondary" style={{ marginBottom: 4 }}>
                  {formatDateTime(a.createdAt)} · {a.action.replace(/_/g, ' ')}: {a.reason}
                </Text>
              ))}
            </Section>
          ) : null}

          {r.resolution ? (
            <Section title="Resolution">
              <Text>
                {r.resolution.action} on {formatDateTime(r.resolution.resolvedAt)}
              </Text>
              {r.resolution.note ? (
                <Text variant="secondary" muted>
                  {r.resolution.note}
                </Text>
              ) : null}
            </Section>
          ) : (
            <Section title="Decision">
              {error ? <Notice tone="danger">{error}</Notice> : null}
              <ChipRow>
                {ACTIONS.map((a) => (
                  <Chip key={a.value} label={a.label} selected={action === a.value} onPress={() => setAction(a.value)} />
                ))}
              </ChipRow>
              {action ? (
                <Text variant="secondary" muted style={{ marginVertical: spacing.sm }}>
                  {ACTIONS.find((a) => a.value === action)?.description}
                </Text>
              ) : null}
              {action === 'suspend' ? (
                <View style={{ marginBottom: spacing.md }}>
                  <Text variant="caption" muted style={{ marginBottom: spacing.xs }}>
                    Days
                  </Text>
                  <ChipRow>
                    {SUSPEND_DAYS.map((d) => (
                      <Chip key={d} label={String(d)} selected={days === d} onPress={() => setDays(d)} />
                    ))}
                  </ChipRow>
                </View>
              ) : null}
              {action ? (
                <>
                  <Field
                    label={action === 'dismiss' ? 'Note for the record' : 'Reason (sent to the member)'}
                    value={reason}
                    onChangeText={setReason}
                    multiline
                    maxLength={1000}
                    error={fields.reason ?? fields.suspendDays}
                    style={{ minHeight: 90, textAlignVertical: 'top' }}
                  />
                  <Button
                    label={`${ACTIONS.find((a) => a.value === action)?.label}…`}
                    kind={action === 'ban' || action === 'suspend' ? 'destructive' : 'primary'}
                    disabled={reason.trim().length < 3}
                    onPress={() => setConfirming(true)}
                  />
                </>
              ) : null}
            </Section>
          )}

          {unbanResult?.ok ? (
            // Shown on its own: once the account is active the appeal controls below disappear.
            <Section title="Appeal">
              <Notice tone="success">{unbanResult.text}</Notice>
            </Section>
          ) : r.reportedUserId && (r.reportedUser.status === 'banned' || r.reportedUser.status === 'suspended') ? (
            <Section title="Appeal">
              <Text variant="secondary" muted style={{ marginBottom: spacing.sm }}>
                Restores a suspended or banned account after a successful appeal. Matches ended by a ban are not restored.
              </Text>
              {unbanResult ? <Notice tone="danger">{unbanResult.text}</Notice> : null}
              <Field label="Reason" value={unbanReason} onChangeText={setUnbanReason} maxLength={1000} />
              <Button
                label="Restore account"
                kind="secondary"
                disabled={unbanReason.trim().length < 3}
                loading={busy && !confirming}
                onPress={() => unban(r.reportedUserId!)}
              />
            </Section>
          ) : null}
        </>
      )}

      <ConfirmSheet
        visible={confirming}
        title={`${ACTIONS.find((a) => a.value === action)?.label ?? ''} this report?`}
        message={
          action === 'ban'
            ? 'The account is closed immediately, every match ends, and the email address can’t be used to sign up again.'
            : action === 'suspend'
              ? `Discovery and messaging are paused for ${days} day${days === 1 ? '' : 's'}.`
              : action === 'warn'
                ? 'The member is emailed a warning with your reason.'
                : 'The report is closed without action.'
        }
        confirmLabel="Confirm"
        danger={action === 'ban' || action === 'suspend'}
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={resolve}
      />
    </Screen>
  );
}
