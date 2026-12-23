import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { weeklyLows, type Money, type Plan } from './calculator';
import { dayText, gbp, runwayTitle } from './words';

const HEIGHT = 120;

/**
 * One bar per week: the least you'll have in the bank that week. Tap a bar to
 * read it. Built from plain boxes, so it needs no chart package.
 */
export function Runway({ money, plan }: { money: Money; plan: Plan }) {
  const { colors } = useTheme();
  const weeks = weeklyLows(money, plan);
  const [picked, setPicked] = useState<number | null>(null);

  const tightest = plan.runsOut ? plan.lowest.day : plan.pinch.day;
  const tightWeek = weeks.reduce((a, w) => (w.day <= tightest ? w : a), weeks[0]!).week;
  const shown = weeks.find((w) => w.week === picked) ?? weeks.find((w) => w.week === tightWeek) ?? weeks[0]!;

  const top = Math.max(100, ...weeks.map((w) => w.low));
  const bottom = Math.min(0, ...weeks.map((w) => w.low));
  const px = HEIGHT / (top - bottom);
  const every = Math.ceil(weeks.length / 10);
  const gap = weeks.length > 20 ? 1 : 4;

  return (
    <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
      <AppText variant="heading">{runwayTitle(money, plan)}</AppText>
      <AppText muted>
        {plan.runsOut
          ? 'The least you’ll have each week, even if you spend nothing except bills and food.'
          : `The least you’ll have each week if you spend ${gbp(plan.safe)} a day.`}
      </AppText>

      <View style={{ flexDirection: 'row', gap }}>
        {weeks.map((w, i) => {
          const on = w.week === shown.week;
          const size = Math.max(3, Math.abs(w.low) * px);
          return (
            <Pressable
              key={w.week}
              onPress={() => setPicked(w.week)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Week ${w.week}, lowest ${gbp(w.low)} on ${dayText(w.day)}`}
              style={{ flex: 1, gap: spacing.xs }}
            >
              <View style={{ height: HEIGHT + 3 }}>
                <View
                  style={{
                    position: 'absolute', left: 0, right: 0, height: size,
                    top: w.low < 0 ? top * px : top * px - size + 3,
                    borderTopLeftRadius: w.low < 0 ? 0 : 4, borderTopRightRadius: w.low < 0 ? 0 : 4,
                    borderBottomLeftRadius: w.low < 0 ? 4 : 0, borderBottomRightRadius: w.low < 0 ? 4 : 0,
                    backgroundColor: w.low < 0 ? colors.danger : colors.accent,
                    opacity: on ? 1 : 0.45,
                  }}
                />
              </View>
              <AppText variant="caption" muted={!on} center>{i % every === 0 ? String(w.week) : ' '}</AppText>
            </Pressable>
          );
        })}
      </View>

      <AppText variant="caption" color={shown.low < 0 ? colors.danger : colors.text}>
        {`Week ${shown.week}${shown.week === tightWeek ? ` is the ${plan.runsOut ? 'lowest' : 'tightest'}` : ''}: down to ${gbp(shown.low)} on ${dayText(shown.day)}.`}
      </AppText>
    </View>
  );
}
