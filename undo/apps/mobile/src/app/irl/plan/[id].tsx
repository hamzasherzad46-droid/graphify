import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GROUP_PLAN_AUDIENCE_LABELS, GROUP_PLAN_VIBE_LABELS, type GroupPlanDto, type MiniPersonDto } from '@undo/shared';
import { ApiError, del, errorMessage, get, post } from '../../../lib/api';
import { keys } from '../../../lib/cache';
import { Button, Field, Header, Loading, Notice, Screen, Section, Text } from '../../../ui/components';
import { Icon } from '../../../ui/icons';
import { ConfirmSheet } from '../../../ui/Sheet';
import { goBack } from '../../../features/navigation';
import { formatWhen } from '../../../features/planner/format';
import { Avatar } from '../../../features/meet/Avatar';
import { radii, spacing, useColors } from '../../../ui/theme';

export default function GroupPlan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: keys.groupPlan(id), queryFn: () => get<GroupPlanDto>(`/v1/irl/plans/${id}`) });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'cancel' | 'leave' | 'remove'; person?: MiniPersonDto } | null>(null);
  const p = q.data;

  async function act(key: string, run: () => Promise<GroupPlanDto>) {
    setBusy(key);
    setError(null);
    try {
      const next = await run();
      qc.setQueryData(keys.groupPlan(id), next);
      void qc.invalidateQueries({ queryKey: keys.groupPlans });
      setConfirm(null);
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError && err.status === 409) void q.refetch();
    } finally {
      setBusy(null);
    }
  }

  if (!p) {
    return (
      <Screen>
        <Header title="Plan" onBack={() => goBack('/irl')} />
        {q.error ? <Notice tone="danger">{errorMessage(q.error)}</Notice> : <Loading />}
      </Screen>
    );
  }

  const host = p.myStatus === 'host';
  const inside = host || p.myStatus === 'approved';
  const started = new Date(p.startsAt).getTime() <= Date.now();
  const full = p.going >= p.cap;

  return (
    <Screen>
      <Header title={p.title} onBack={() => goBack('/irl')} />
      {p.cancelled ? <Notice tone="warning">The host cancelled this plan.</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <View style={{ gap: spacing.sm, marginBottom: spacing.lg }}>
        <Line icon="calendar" text={formatWhen(p.startsAt)} />
        <Line icon="pin" text={`${p.area}${p.distanceKm !== null ? ` · ${p.distanceKm} km away` : ''}`} />
        <Line icon="people" text={`${p.going} of ${p.cap} going · ${GROUP_PLAN_VIBE_LABELS[p.vibe]} · For ${GROUP_PLAN_AUDIENCE_LABELS[p.audience].toLowerCase()}`} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Avatar uri={p.host.thumbUrl} size={32} />
          <Text variant="secondary">Hosted by {host ? 'you' : p.host.displayName}</Text>
        </View>
      </View>

      <View style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, gap: spacing.xxs, marginBottom: spacing.lg }}>
        <Text variant="overline" muted>
          Exact address
        </Text>
        {p.address ? (
          <Text selectable testID="plan-address-shown">
            {p.address}
          </Text>
        ) : (
          <Text muted>Shown once the host approves you.</Text>
        )}
      </View>

      {inside && !p.cancelled ? (
        <Button
          label={p.unread ? `Group chat (${p.unread} new)` : 'Group chat'}
          icon="chat"
          onPress={() => router.push({ pathname: '/irl/chat/[id]', params: { id: p.id } })}
          style={{ marginBottom: spacing.lg }}
          testID="open-group-chat"
        />
      ) : null}

      {!host && !p.cancelled ? (
        <Section title="Joining">
          {p.myStatus === 'approved' ? (
            <>
              <Notice tone="success">You’re in. See you there.</Notice>
              <Button label="Leave the plan" kind="danger" onPress={() => setConfirm({ kind: 'leave' })} />
            </>
          ) : p.myStatus === 'requested' ? (
            <>
              <Notice>You asked to join. The host decides; you’ll be told either way.</Notice>
              <Button label="Withdraw request" kind="secondary" loading={busy === 'leave'} onPress={() => void act('leave', () => del<GroupPlanDto>(`/v1/irl/plans/${p.id}/join`))} />
            </>
          ) : p.myStatus === 'declined' || p.myStatus === 'removed' ? (
            <Notice>The host can’t take you on this plan.</Notice>
          ) : started ? (
            <Notice>This plan has started.</Notice>
          ) : full ? (
            <Notice>This plan is full.</Notice>
          ) : (
            <>
              <Field
                label="A note for the host (optional)"
                value={note}
                onChangeText={setNote}
                placeholder="Say hi, or who you’d bring"
                maxLength={140}
                testID="join-note"
              />
              <Button
                label="Ask to join"
                loading={busy === 'join'}
                onPress={() => void act('join', () => post<GroupPlanDto>(`/v1/irl/plans/${p.id}/join`, note.trim() ? { note: note.trim() } : {}))}
                testID="ask-to-join"
              />
            </>
          )}
        </Section>
      ) : null}

      {host && p.requests.length ? (
        <Section title={`Asking to join (${p.requests.length})`}>
          {p.requests.map((r) => (
            <View key={r.userId} style={{ gap: spacing.xs, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Avatar uri={r.thumbUrl} size={44} />
                <View style={{ flex: 1 }}>
                  <Text variant="title">
                    {r.displayName}, {r.age}
                  </Text>
                  {r.note ? (
                    <Text variant="secondary" muted>
                      “{r.note}”
                    </Text>
                  ) : null}
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button
                  label="Approve"
                  style={{ flex: 1 }}
                  disabled={full}
                  loading={busy === `approve-${r.userId}`}
                  onPress={() => void act(`approve-${r.userId}`, () => post<GroupPlanDto>(`/v1/irl/plans/${p.id}/decide`, { userId: r.userId, approve: true }))}
                  testID={`approve-${r.userId}`}
                />
                <Button
                  label="Decline"
                  kind="secondary"
                  style={{ flex: 1 }}
                  loading={busy === `decline-${r.userId}`}
                  onPress={() => void act(`decline-${r.userId}`, () => post<GroupPlanDto>(`/v1/irl/plans/${p.id}/decide`, { userId: r.userId, approve: false }))}
                />
              </View>
            </View>
          ))}
          {full ? (
            <Text variant="secondary" muted style={{ marginTop: spacing.xs }}>
              The plan is full. Remove someone to approve another person.
            </Text>
          ) : null}
        </Section>
      ) : null}

      {inside ? (
        <Section title="Who’s going">
          {p.members.map((m) => (
            <View key={m.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs }}>
              <Avatar uri={m.thumbUrl} size={40} />
              <Text style={{ flex: 1 }}>
                {m.displayName}
                {m.host ? ' (host)' : ''}
              </Text>
              {host && !m.host && !p.cancelled ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${m.displayName}`} hitSlop={8} onPress={() => setConfirm({ kind: 'remove', person: m })}>
                  <Text variant="caption" color={c.danger}>
                    Remove
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </Section>
      ) : null}

      {host && !p.cancelled ? <Button label="Cancel the plan" kind="danger" onPress={() => setConfirm({ kind: 'cancel' })} testID="cancel-plan" /> : null}
      {!host ? (
        <Button
          label={`Report ${p.host.displayName}`}
          kind="ghost"
          icon="flag"
          onPress={() => router.push({ pathname: '/report', params: { userId: p.host.userId, name: p.host.displayName, context: 'profile' } })}
          style={{ marginTop: spacing.md }}
        />
      ) : null}
      <Text variant="caption" muted style={{ marginTop: spacing.lg }}>
        Meet in public where you can, tell a friend where you’re going, and arrange your own way home. UNDO doesn’t check plans or
        addresses.
      </Text>

      <ConfirmSheet
        visible={!!confirm}
        title={confirm?.kind === 'cancel' ? 'Cancel this plan?' : confirm?.kind === 'leave' ? 'Leave this plan?' : `Remove ${confirm?.person?.displayName ?? ''}?`}
        message={
          confirm?.kind === 'cancel'
            ? 'Everyone going or asking is told, and the group chat closes.'
            : confirm?.kind === 'leave'
              ? 'You’ll lose the address and the group chat. You can ask again while there’s room.'
              : 'They lose the address and the group chat, and can’t ask to join this plan again.'
        }
        confirmLabel={confirm?.kind === 'cancel' ? 'Cancel plan' : confirm?.kind === 'leave' ? 'Leave' : 'Remove'}
        danger
        busy={busy !== null}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm?.kind === 'cancel') void act('cancel', () => del<GroupPlanDto>(`/v1/irl/plans/${p.id}`));
          else if (confirm?.kind === 'leave') void act('leave', () => del<GroupPlanDto>(`/v1/irl/plans/${p.id}/join`));
          else if (confirm?.person) void act('remove', () => post<GroupPlanDto>(`/v1/irl/plans/${p.id}/remove`, { userId: confirm.person!.userId }));
        }}
      />
    </Screen>
  );
}

function Line({ icon, text }: { icon: 'calendar' | 'pin' | 'people'; text: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <Icon name={icon} size={20} color={c.textSecondary} />
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}
