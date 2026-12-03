import { View } from 'react-native';
import { router } from 'expo-router';
import type { MeDto } from '@undo/shared';
import { ONBOARDING_ROUTES } from '../lib/session';
import { Text } from '../ui/components';
import { radii, spacing, useColors } from '../ui/theme';

const ORDER = ['verify_email', 'age_check', 'profile', 'photos', 'preferences'] as const;

export function goToNextStep(me: MeDto): void {
  router.replace(ONBOARDING_ROUTES[me.nextStep]);
}

export function StepHeader({ step, title, subtitle }: { step: (typeof ORDER)[number]; title: string; subtitle?: string }) {
  const c = useColors();
  const index = ORDER.indexOf(step);
  return (
    <View style={{ marginBottom: spacing.xl, gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Step ${index + 1} of ${ORDER.length}`}>
        {ORDER.map((s, i) => (
          <View key={s} style={{ flex: 1, height: 4, borderRadius: radii.pill, backgroundColor: i <= index ? c.primary : c.border }} />
        ))}
      </View>
      <Text variant="overline" muted>
        Step {index + 1} of {ORDER.length}
      </Text>
      <Text variant="displayM" accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text muted>{subtitle}</Text> : null}
    </View>
  );
}
