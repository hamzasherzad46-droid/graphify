import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { PlanDto } from '@undo/shared';
import { errorMessage, get } from '../lib/api';
import { keys } from '../lib/cache';
import { Button, Header, Loading, Notice, Screen, Text } from '../ui/components';
import { Icon } from '../ui/icons';
import { goBack } from '../features/navigation';
import { chosenIdea, formatWhen } from '../features/planner/format';
import { spacing, useColors } from '../ui/theme';

function statusText(plan: PlanDto): string {
  const chosen = chosenIdea(plan);
  switch (plan.status) {
    case 'planning':
      return plan.ideas.length ? `Planning · ${plan.ideas.length} ${plan.ideas.length === 1 ? 'idea' : 'ideas'}` : 'Planning · no ideas yet';
    case 'confirmed':
      return chosen ? `Confirmed · ${formatWhen(chosen.startsAt)}` : 'Confirmed';
    case 'past':
      return chosen ? `Happened · ${formatWhen(chosen.startsAt)}` : 'Happened';
    default:
      return 'Cancelled';
  }
}

/** Plans with your matches: current ones first, then those from the last two months. */
export default function Plans() {
  const c = useColors();
  const plans = useQuery({ queryKey: keys.plans, queryFn: () => get<PlanDto[]>('/v1/plans'), refetchOnMount: 'always' });

  return (
    <Screen>
      <Header title="Your plans" onBack={() => goBack('/you')} />
      {plans.isLoading ? (
        <Loading />
      ) : plans.error ? (
        <>
          <Notice tone="danger">{errorMessage(plans.error)}</Notice>
          <Button label="Try again" kind="secondary" onPress={() => void plans.refetch()} />
        </>
      ) : !plans.data?.length ? (
        <View style={{ gap: spacing.md }}>
          <Text muted>
            No plans yet. Open a chat and choose “Plan something” from the menu to suggest what, where and when.
          </Text>
          <Button label="Go to matches" kind="secondary" onPress={() => router.replace('/chats')} />
        </View>
      ) : (
        <View>
          {plans.data.map((p) => {
            const chosen = chosenIdea(p);
            const ended = p.status === 'cancelled' || p.status === 'past';
            return (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`${p.title} with ${p.other.displayName ?? 'your match'}. ${statusText(p)}`}
                onPress={() => router.push({ pathname: '/plan/[id]', params: { id: p.id } })}
                testID="plan-row"
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  paddingVertical: spacing.md,
                  borderBottomWidth: 1,
                  borderBottomColor: c.border,
                  opacity: pressed ? 0.7 : ended ? 0.65 : 1,
                })}
              >
                <Icon name="calendar" size={22} color={p.status === 'confirmed' ? c.primaryText : c.textSecondary} />
                <View style={{ flex: 1 }}>
                  <Text variant="title" numberOfLines={1}>
                    {chosen && p.status !== 'cancelled' ? chosen.title : p.title}
                  </Text>
                  <Text variant="secondary" muted numberOfLines={1}>
                    With {p.other.displayName ?? 'your match'} · {statusText(p)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
