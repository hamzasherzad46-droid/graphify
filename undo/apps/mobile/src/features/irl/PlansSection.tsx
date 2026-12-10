import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { GROUP_PLAN_AUDIENCE_LABELS, GROUP_PLAN_VIBE_LABELS, type GroupPlansDto, type GroupPlanSummaryDto } from '@undo/shared';
import { errorMessage, get } from '../../lib/api';
import { keys } from '../../lib/cache';
import { Button, Loading, Notice, Text } from '../../ui/components';
import { formatWhen } from '../planner/format';
import { Avatar } from '../meet/Avatar';
import { radii, spacing, useColors } from '../../ui/theme';

const STATUS: Record<string, string> = {
  host: 'Hosting',
  requested: 'Asked to join',
  approved: 'Going',
};

export function PlansSection() {
  const q = useQuery({ queryKey: keys.groupPlans, queryFn: () => get<GroupPlansDto>('/v1/irl/plans') });
  const d = q.data;
  return (
    <View style={{ gap: spacing.md }}>
      <Text muted>
        Host a plan or a party, or ask to join one. The host approves who comes, everyone approved gets a group chat, and the exact
        address is only shown to them.
      </Text>
      <Button label="Host a plan" icon="plus" onPress={() => router.push('/irl/new-plan')} testID="host-plan" />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <View style={{ gap: spacing.sm }}>
          <Notice tone="danger">{errorMessage(q.error)}</Notice>
          <Button label="Try again" kind="secondary" onPress={() => void q.refetch()} />
        </View>
      ) : d ? (
        <>
          {d.mine.length ? (
            <View style={{ gap: spacing.sm }}>
              <Text variant="overline" muted>
                Your plans
              </Text>
              {d.mine.map((p) => (
                <PlanRow key={p.id} plan={p} />
              ))}
            </View>
          ) : null}
          <View style={{ gap: spacing.sm }}>
            <Text variant="overline" muted>
              Near you
            </Text>
            {d.notice ? <Notice>{d.notice}</Notice> : null}
            {d.nearby.length ? (
              d.nearby.map((p) => <PlanRow key={p.id} plan={p} />)
            ) : (
              <Text muted>No plans near you yet. Host one: it only takes a minute.</Text>
            )}
          </View>
        </>
      ) : null}
    </View>
  );
}

export function PlanRow({ plan }: { plan: GroupPlanSummaryDto }) {
  const c = useColors();
  const status = plan.cancelled ? 'Cancelled' : plan.myStatus ? STATUS[plan.myStatus] : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${plan.title}. ${formatWhen(plan.startsAt)}, ${plan.area}. ${plan.going} of ${plan.cap} going.${status ? ` ${status}.` : ''}${plan.unread ? ` ${plan.unread} unread.` : ''}`}
      onPress={() => router.push({ pathname: '/irl/plan/[id]', params: { id: plan.id } })}
      style={({ pressed }) => ({
        gap: spacing.xs,
        padding: spacing.md,
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: pressed ? c.surface : 'transparent',
        opacity: plan.cancelled ? 0.6 : 1,
      })}
      testID="group-plan-row"
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Text variant="title" numberOfLines={1} style={{ flex: 1 }}>
          {plan.title}
        </Text>
        {plan.unread ? (
          <View style={{ minWidth: 22, height: 22, borderRadius: radii.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
            <Text variant="caption" color={c.onPrimary}>
              {plan.unread}
            </Text>
          </View>
        ) : null}
      </View>
      <Text variant="secondary" muted>
        {formatWhen(plan.startsAt)} · {plan.area}
        {plan.distanceKm !== null ? ` · ${plan.distanceKm} km` : ''}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Avatar uri={plan.host.thumbUrl} size={24} />
        <Text variant="caption" muted style={{ flex: 1 }} numberOfLines={1}>
          {plan.host.displayName} · {GROUP_PLAN_VIBE_LABELS[plan.vibe]} · {GROUP_PLAN_AUDIENCE_LABELS[plan.audience]} · {plan.going}/{plan.cap} going
        </Text>
        {status ? (
          <Text variant="caption" color={plan.cancelled ? c.danger : c.primaryText}>
            {status}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
