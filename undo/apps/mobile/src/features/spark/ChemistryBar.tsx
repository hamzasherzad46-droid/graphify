import { View } from 'react-native';
import { Text } from '../../ui/components';
import { radii, spacing, useColors } from '../../ui/theme';

/** How far two people are towards a full chemistry bar (one step per question both answered). */
export function ChemistryBar({ done, target, compact = false }: { done: number; target: number; compact?: boolean }) {
  const c = useColors();
  const filled = Math.min(done, target);
  const full = filled >= target;
  const label = full ? 'Chemistry bar full' : `Chemistry: ${filled} of ${target} questions answered together`;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} aria-valuemin={0} aria-valuemax={target} aria-valuenow={filled}>
      {compact ? null : (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.xxs }}>
          <Text variant="caption" muted>
            Chemistry
          </Text>
          <Text variant="caption" muted testID="chemistry-count">
            {full ? 'Full' : `${filled} of ${target}`}
          </Text>
        </View>
      )}
      <View
        style={{
          flexDirection: 'row',
          gap: 3,
          height: compact ? 4 : 8,
        }}
      >
        {Array.from({ length: target }, (_, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              borderRadius: radii.pill,
              backgroundColor: i < filled ? (full ? c.accent : c.primary) : c.border,
            }}
          />
        ))}
      </View>
    </View>
  );
}
