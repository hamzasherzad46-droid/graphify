import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, Loading, Screen } from '@/components/ui';
import { datesOf, bankDay, makePlan, toDay, type Direction, type Money } from '@/features/money/calculator';
import { useMoney, useToday } from '@/features/money/api';
import { BalanceForm, KeptBackForm, SpendForm, UnsureQuestions } from '@/features/money/forms';
import { Runway } from '@/features/money/Runway';
import { dayText, gbp, headline, reason, REPEAT_LABEL, whatsMissing } from '@/features/money/words';
import { useTheme } from '@/theme/ThemeProvider';
import { minTapTarget, spacing } from '@/theme/tokens';

const RULES = [
  'It checks every day for at least ten weeks, or until your last dated loan or bill if that’s later. The number is the most you could spend every day without running out.',
  'Bills leave before money lands on the same day, because that’s how banks usually do it.',
  'Money due at a weekend counts from the Monday. Bank holidays aren’t checked, so if yours falls on one, use the next working day.',
  'Your overdraft never counts as money you have.',
  'It only knows what you type. It isn’t connected to your bank, and nobody else can see it.',
];

export default function SafeToSpend() {
  const today = useToday();
  const { data: money, isPending, refetch } = useMoney();
  if (isPending) return <Loading />;
  // If a reload fails, carry on with the figures we already have.
  if (!money) {
    return (
      <Screen underHeader>
        <AppText>Couldn’t load your figures. Check your connection.</AppText>
        <Button title="Try again" onPress={() => void refetch()} />
      </Screen>
    );
  }

  const fresh = !!money.balance && toDay(money.balance.on) === today;
  const plan = fresh ? makePlan(money, today) : null;
  const missing = plan ? whatsMissing(money, plan) : null;

  return (
    <Screen scroll underHeader>
      <View style={{ gap: spacing.xs }}>
        {plan ? (
          <>
            <AppText variant="label">{plan.spent ? 'Left to spend today' : 'Safe to spend today'}</AppText>
            <AppText variant="hero">{headline(Math.max(0, plan.left))}</AppText>
            <AppText>{reason(money, plan)}</AppText>
            {missing ? <AppText muted>{missing}</AppText> : null}
          </>
        ) : (
          <>
            <AppText variant="heading">What’s in your bank right now?</AppText>
            <AppText muted>
              {money.balance
                ? `Your last number was from ${dayText(toDay(money.balance.on))}, so it’s out of date. Check your bank and type today’s balance.`
                : 'Type the exact balance. You’ll get one number back: what you can spend today and still have food money in week 10.'}
            </AppText>
          </>
        )}
      </View>

      {plan ? <UnsureQuestions money={money} today={today} /> : null}
      {plan ? <SpendForm money={money} plan={plan} /> : null}
      {/* The key resets the box when the saved balance changes. */}
      <BalanceForm key={plan ? plan.inBank : `old-${today}`} money={money} today={today} plan={plan} />
      {plan ? <Runway money={money} plan={plan} /> : null}

      <ItemList money={money} today={today} direction="out" />
      <ItemList money={money} today={today} direction="in" />
      <KeptBackForm money={money} today={today} />

      <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
        <AppText variant="heading">How it gets the number</AppText>
        {RULES.map((r) => <AppText key={r} muted>{r}</AppText>)}
      </View>
    </Screen>
  );
}

function ItemList({ money, today, direction }: { money: Money; today: number; direction: Direction }) {
  const { colors } = useTheme();
  const out = direction === 'out';
  const rows = money.items
    .filter((i) => i.direction === direction)
    .map((item) => ({ item, next: datesOf(item, today, today + 400)[0] ?? null }))
    .sort((a, b) => (a.next ?? Infinity) - (b.next ?? Infinity));

  return (
    <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
      <AppText variant="heading">{out ? 'Going out' : 'Coming in'}</AppText>
      {rows.length === 0 ? <AppText muted>{out ? 'Nothing yet. Start with rent.' : 'Nothing yet. Add your next loan or payday.'}</AppText> : null}
      {rows.map(({ item, next }) => {
        const monday = !out && next !== null && bankDay(next) !== next ? `, counted from ${dayText(bankDay(next))}` : '';
        const when = next === null ? 'Finished' : `${dayText(next)}${monday}`;
        return (
          <Pressable
            key={item.id}
            onPress={() => router.push({ pathname: '/money/item', params: { id: item.id } })}
            accessibilityRole="button"
            accessibilityHint="Opens it to change or delete"
            style={({ pressed }) => ({
              minHeight: minTapTarget + 8, flexDirection: 'row', alignItems: 'center', gap: spacing.md,
              borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1,
            })}
          >
            <View style={{ flex: 1, paddingVertical: spacing.sm }}>
              <AppText variant="label">{item.name}</AppText>
              <AppText variant="caption" muted>
                {`${when}${item.repeats === 'once' ? '' : `, ${REPEAT_LABEL[item.repeats].toLowerCase()}`}${item.endsOn ? ` until ${dayText(toDay(item.endsOn))}` : ''}`}
              </AppText>
            </View>
            <AppText variant="heading">{gbp(item.amount)}</AppText>
          </Pressable>
        );
      })}
      <Button
        title={out ? 'Add rent or a bill' : 'Add a loan or payday'}
        variant="secondary"
        onPress={() => router.push({ pathname: '/money/item', params: { direction } })}
      />
    </View>
  );
}
