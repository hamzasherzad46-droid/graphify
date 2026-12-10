import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { keys } from '../../lib/cache';
import { useSession } from '../../lib/session';
import { Segmented, Text } from '../../ui/components';
import { EventsSection } from '../../features/irl/EventsSection';
import { PlansSection } from '../../features/irl/PlansSection';
import { BlindDateSection } from '../../features/irl/BlindDateSection';
import { spacing, useColors } from '../../ui/theme';

type Section = 'events' | 'plans' | 'blind';

/** In real life: events near you, group plans, and the blind date pool. */
export default function Irl() {
  const c = useColors();
  const qc = useQueryClient();
  const { capabilities } = useSession();
  const f = capabilities?.features;
  const params = useLocalSearchParams<{ section?: string }>();
  const sections: Array<{ value: Section; label: string }> = [
    ...(f?.irlEvents ? [{ value: 'events' as const, label: 'Events' }] : []),
    ...(f?.irlPlans ? [{ value: 'plans' as const, label: 'Plans' }] : []),
    ...(f?.blindDate ? [{ value: 'blind' as const, label: 'Blind date' }] : []),
  ];
  const fallback = sections[0]?.value ?? 'plans';
  const [section, setSection] = useState<Section>(fallback);
  const [refreshing, setRefreshing] = useState(false);

  // A link (or a notification) can open a section directly: /irl?section=blind.
  useEffect(() => {
    const wanted = params.section as Section | undefined;
    if (wanted && sections.some((s) => s.value === wanted)) setSection(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.section]);
  const shown = sections.some((s) => s.value === section) ? section : fallback;

  async function refresh() {
    setRefreshing(true);
    const key = shown === 'events' ? ['irl-events'] : shown === 'plans' ? keys.groupPlans : keys.blindDate;
    await qc.invalidateQueries({ queryKey: key });
    setRefreshing(false);
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xl, gap: spacing.md }}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        >
          <Text variant="displayM" accessibilityRole="header">
            IRL
          </Text>
          {sections.length > 1 ? <Segmented label="Show" options={sections} value={shown} onChange={setSection} testID="irl-section" /> : null}
          {shown === 'events' ? <EventsSection /> : shown === 'plans' ? <PlansSection /> : <BlindDateSection />}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
