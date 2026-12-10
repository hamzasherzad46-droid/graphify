import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminUserDetailDto } from '@undo/shared';
import { errorMessage, fieldErrors, get, post } from '../../../lib/api';
import { mediaUrl } from '../../../lib/config';
import { Button, Chip, ChipRow, Field, Header, Loading, Notice, Screen, Section, Text } from '../../../ui/components';
import { ConfirmSheet } from '../../../ui/Sheet';
import { goBack } from '../../../features/navigation';
import { PremiumAdmin } from '../../../features/console/PremiumAdmin';
import { categoryLabel, formatDateTime, PRIORITY_LABELS, STATUS_LABELS } from '../../../features/moderation';
import { radii, spacing, useColors } from '../../../ui/theme';

type Action = 'warn' | 'suspend' | 'ban';
const ACTIONS: Array<{ value: Action; label: string; description: string }> = [
  { value: 'warn', label: 'Warn', description: 'Emails the member a warning with your reason.' },
  { value: 'suspend', label: 'Suspend', description: 'Pauses discovery and messaging for the chosen number of days.' },
  { value: 'ban', label: 'Ban', description: 'Closes the account, ends every match, cancels any UNDO+ or UNDUX subscription and blocks the email from signing up again.' },
];
const SUSPEND_DAYS = [1, 3, 7, 14, 30];

export default function MemberDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const qc = useQueryClient();
  const user = useQuery({ queryKey: ['admin', 'user', id], queryFn: () => get<AdminUserDetailDto>(`/v1/admin/users/${id}`) });
  const [action, setAction] = useState<Action | null>(null);
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [confirming, setConfirming] = useState<'action' | 'restore' | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(kind: 'action' | 'restore') {
    setBusy(true);
    setNotice(null);
    setFields({});
    try {
      if (kind === 'action' && action) {
        await post(`/v1/admin/users/${id}/action`, { action, reason, ...(action === 'suspend' ? { suspendDays: days } : {}) });
        setNotice({ tone: 'success', text: action === 'warn' ? 'Warning sent.' : action === 'suspend' ? `Suspended for ${days} days.` : 'Account banned.' });
      } else {
        await post(`/v1/admin/users/${id}/unban`, { reason });
        setNotice({ tone: 'success', text: 'The account is active again.' });
      }
      setAction(null);
      setReason('');
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (err) {
      setFields(fieldErrors(err));
      setNotice({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  const u = user.data;
  const chosen = ACTIONS.find((a) => a.value === action);

  return (
    <Screen>
      <Header title="Member" onBack={() => goBack('/moderation?section=members')} />
      {user.isLoading ? (
        <Loading />
      ) : user.error || !u ? (
        <Notice tone="danger">{errorMessage(user.error)}</Notice>
      ) : (
        <>
          <Text variant="overline" color={u.status === 'active' ? c.textSecondary : c.danger}>
            {STATUS_LABELS[u.status]}
            {u.suspendedUntil ? ` until ${formatDateTime(u.suspendedUntil)}` : ''}
            {u.staffRole ? ` · ${u.staffRole}` : ''}
          </Text>
          <Text variant="displayS">{u.displayName ?? 'No profile yet'}</Text>
          <Text variant="secondary" muted selectable style={{ marginBottom: spacing.lg }}>
            {u.email} · ID {u.userId}
          </Text>
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

          <Section title="Account">
            <Fact label="Joined" value={formatDateTime(u.createdAt)} />
            <Fact label="Last active" value={u.lastActiveAt ? formatDateTime(u.lastActiveAt) : 'Never'} />
            <Fact label="Email verified" value={u.emailVerified ? 'Yes' : 'No'} />
            <Fact label="Age check passed" value={u.ageVerified ? 'Yes' : 'No'} />
            <Fact label="Current matches" value={String(u.matchCount)} />
            <Fact label="Reports they made" value={String(u.reportsMade)} />
          </Section>

          {u.profile ? (
            <Section title="Profile">
              {u.profile.photos.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm }}>
                  {u.profile.photos.map((p) => (
                    <View key={p.url}>
                      <Image
                        source={{ uri: mediaUrl(p.url) }}
                        style={{ width: 96, height: 120, borderRadius: 10, backgroundColor: c.surface, opacity: p.status === 'rejected' ? 0.4 : 1 }}
                        contentFit="cover"
                        accessibilityLabel={`Profile photo, ${p.status}`}
                      />
                      {p.status !== 'approved' ? (
                        <Text variant="caption" color={p.status === 'rejected' ? c.danger : c.textSecondary}>
                          {p.status === 'pending' ? 'Waiting for review' : 'Rejected'}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
              <Text variant="secondary" muted>
                {u.profile.city}
              </Text>
              {u.profile.bio ? <Text style={{ marginTop: spacing.xs }}>{u.profile.bio}</Text> : null}
              {u.profile.prompts.map((p) => (
                <View key={p.question} style={{ marginTop: spacing.sm }}>
                  <Text variant="caption" muted>
                    {p.question}
                  </Text>
                  <Text>{p.answer}</Text>
                </View>
              ))}
              {u.profile.songs.length ? (
                <View style={{ marginTop: spacing.sm }}>
                  <Text variant="caption" muted>
                    Soundtrack
                  </Text>
                  {u.profile.songs.map((line, i) => (
                    <Text key={i}>{line}</Text>
                  ))}
                </View>
              ) : null}
            </Section>
          ) : null}

          <Section title={`Reports about them (${u.reportsAbout.length})`}>
            {u.reportsAbout.length ? (
              u.reportsAbout.map((r) => (
                <Pressable
                  key={r.id}
                  accessibilityRole="button"
                  onPress={() => router.push(`/moderation/report/${r.id}`)}
                  style={({ pressed }) => ({
                    padding: spacing.sm,
                    borderRadius: radii.card,
                    borderWidth: 1,
                    borderColor: c.border,
                    marginBottom: spacing.xs,
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                  <Text variant="secondary">
                    {categoryLabel(r.category)} · {PRIORITY_LABELS[r.priority]} · {r.status}
                  </Text>
                  <Text variant="caption" muted>
                    {formatDateTime(r.createdAt)} · from {r.context}
                  </Text>
                </Pressable>
              ))
            ) : (
              <Text muted>None.</Text>
            )}
          </Section>

          <Section title="Earlier actions">
            {u.actions.length ? (
              u.actions.map((a, i) => (
                <Text key={`${a.createdAt}-${i}`} variant="secondary" style={{ marginBottom: 4 }}>
                  {formatDateTime(a.createdAt)} · {a.action}
                  {a.staffName ? ` by ${a.staffName}` : ''}: {a.reason}
                </Text>
              ))
            ) : (
              <Text muted>None.</Text>
            )}
          </Section>

          <PremiumAdmin userId={u.userId} premium={u.premium} banned={u.status === 'banned'} />

          {u.staffRole ? (
            <Section title="Take action">
              <Text muted>This is a staff account. An admin must remove its staff access before it can be actioned.</Text>
            </Section>
          ) : u.status === 'banned' || u.status === 'suspended' ? (
            <Section title="Restore">
              <Text variant="secondary" muted style={{ marginBottom: spacing.sm }}>
                For a successful appeal. Matches ended by a ban are not restored.
              </Text>
              <Field label="Reason" value={reason} onChangeText={setReason} maxLength={1000} error={fields.reason} />
              <Button label="Restore account" kind="secondary" disabled={reason.trim().length < 3} onPress={() => setConfirming('restore')} />
            </Section>
          ) : (
            <Section title="Take action">
              <ChipRow>
                {ACTIONS.map((a) => (
                  <Chip key={a.value} label={a.label} selected={action === a.value} onPress={() => setAction(a.value)} testID={`member-action-${a.value}`} />
                ))}
              </ChipRow>
              {chosen ? (
                <>
                  <Text variant="secondary" muted style={{ marginVertical: spacing.sm }}>
                    {chosen.description}
                  </Text>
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
                  <Field
                    label="Reason (sent to the member)"
                    value={reason}
                    onChangeText={setReason}
                    multiline
                    maxLength={1000}
                    error={fields.reason ?? fields.suspendDays}
                    style={{ minHeight: 90, textAlignVertical: 'top' }}
                    testID="member-action-reason"
                  />
                  <Button
                    label={`${chosen.label}…`}
                    kind={action === 'warn' ? 'primary' : 'destructive'}
                    disabled={reason.trim().length < 3}
                    onPress={() => setConfirming('action')}
                    testID="member-action-submit"
                  />
                </>
              ) : null}
            </Section>
          )}
        </>
      )}

      <ConfirmSheet
        visible={confirming !== null}
        title={
          confirming === 'restore'
            ? 'Restore this account?'
            : action === 'ban'
              ? 'Ban this account?'
              : action === 'suspend'
                ? `Suspend for ${days} days?`
                : 'Send a warning?'
        }
        message={
          confirming === 'restore'
            ? 'They can sign in and use UNDO again straight away.'
            : `${chosen?.description ?? ''} The member is emailed your reason.`
        }
        confirmLabel={confirming === 'restore' ? 'Restore' : (chosen?.label ?? 'Confirm')}
        danger={confirming === 'action' && action !== 'warn'}
        busy={busy}
        onCancel={() => setConfirming(null)}
        onConfirm={() => confirming && void submit(confirming)}
      />
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 4 }}>
      <Text variant="secondary" muted>
        {label}
      </Text>
      <Text variant="secondary">{value}</Text>
    </View>
  );
}
