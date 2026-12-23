import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { AppText, Card } from '@/components/ui';
import { makePlan, toDay } from './calculator';
import { useMoney, useToday } from './api';
import { headline, reason } from './words';

/** The one-number card on Home. Tap it to open the full screen. */
export function MoneyCard() {
  const today = useToday();
  const { data: money, isError } = useMoney();

  const fresh = !!money?.balance && toDay(money.balance.on) === today;
  const plan = money && fresh ? makePlan(money, today) : null;

  const [title, detail] = plan
    ? [plan.spent ? 'Left to spend today' : 'Safe to spend today', reason(money!, plan)]
    : ['Safe to spend today',
        isError ? 'Couldn’t load your figures. Tap to try again.'
        : !money ? 'Loading…'
        : money.balance ? 'Type today’s bank balance to get today’s number.'
        : 'One number, after rent, bills and food. Type your bank balance to get it.'];

  return (
    <Pressable
      onPress={() => router.push('/money')}
      accessibilityRole="button"
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <Card>
        <AppText variant="label">{title}</AppText>
        {plan ? <AppText variant="number">{headline(Math.max(0, plan.left))}</AppText> : null}
        <AppText muted>{detail}</AppText>
      </Card>
    </Pressable>
  );
}
