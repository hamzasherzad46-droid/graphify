import { ScrollView, View } from 'react-native';
import { Chip, Text } from '../../ui/components';
import { TIME_SLOTS, atSlot, dayLabel, formatTime, formatWhen, upcomingDays } from '../planner/format';
import { spacing, useColors } from '../../ui/theme';

/** A day and a half-hour time, as chips. `minLeadMs`: how far ahead the time must be. */
export function WhenPicker({
  days: dayCount,
  day,
  slot,
  onDay,
  onSlot,
  minLeadMs,
  error,
  label = 'When',
  testID = 'when',
}: {
  days: number;
  day: number | null;
  slot: number | null;
  onDay: (i: number) => void;
  onSlot: (m: number | null) => void;
  minLeadMs: number;
  error?: string;
  label?: string;
  testID?: string;
}) {
  const c = useColors();
  const days = upcomingDays(dayCount);
  const chosenDay = day === null ? null : days[day]!;
  const open = (d: Date, m: number) => atSlot(d, m).getTime() > Date.now() + minLeadMs;
  const slots = TIME_SLOTS.filter((m) => !chosenDay || open(chosenDay, m));
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="caption" muted>
        {label}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs, paddingVertical: spacing.xxs }}>
        {days.map((d, i) =>
          TIME_SLOTS.some((m) => open(d, m)) ? (
            <Chip
              key={d.toISOString()}
              label={dayLabel(d)}
              selected={day === i}
              onPress={() => {
                onDay(i);
                if (slot !== null && !open(d, slot)) onSlot(null);
              }}
              testID={`${testID}-day-${i}`}
            />
          ) : null,
        )}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs, paddingVertical: spacing.xxs }}>
        {slots.map((m) => (
          <Chip key={m} label={formatTime(atSlot(days[0]!, m))} selected={slot === m} onPress={() => onSlot(m)} testID={`${testID}-time-${m}`} />
        ))}
      </ScrollView>
      {error ? (
        <Text variant="caption" color={c.danger} accessibilityRole="alert">
          {error}
        </Text>
      ) : chosenDay && slot !== null ? (
        <Text variant="caption" muted>
          {formatWhen(atSlot(chosenDay, slot).toISOString())}
        </Text>
      ) : null}
    </View>
  );
}

/** The chosen day and slot as a Date, or null. */
export function whenOf(dayCount: number, day: number | null, slot: number | null): Date | null {
  if (day === null || slot === null) return null;
  const d = upcomingDays(dayCount)[day];
  return d ? atSlot(d, slot) : null;
}
