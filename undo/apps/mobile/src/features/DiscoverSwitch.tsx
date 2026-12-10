import type { ReactNode } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { ConnectionsDto } from '@undo/shared';
import { get } from '../lib/api';
import { keys } from '../lib/cache';
import { useSession } from '../lib/session';
import { fonts, spacing, useColors } from '../ui/theme';

export type DiscoverSection = 'people' | 'wheel' | 'mutuals';

const SECTIONS: Array<{ id: DiscoverSection; label: string; href: '/discover' | '/discover/wheel' | '/discover/mutuals' }> = [
  { id: 'people', label: 'People', href: '/discover' },
  { id: 'wheel', label: 'Wheel', href: '/discover/wheel' },
  { id: 'mutuals', label: 'Mutuals', href: '/discover/mutuals' },
];

/**
 * The switch at the top of Discover: People, Wheel and Mutuals (the last two only when switched
 * on for this copy of UNDO). `right` holds the screen's own buttons, on the same row.
 */
export function DiscoverSwitch({ current, right }: { current: DiscoverSection; right?: ReactNode }) {
  const c = useColors();
  const { capabilities } = useSession();
  const mutualsOn = !!capabilities?.features.mutuals;
  // The same query as the Connections screen and the tab bar badge, so it is fetched once.
  const connections = useQuery({
    queryKey: keys.connections,
    queryFn: () => get<ConnectionsDto>('/v1/connections'),
    enabled: mutualsOn,
  });
  const incoming = connections.data?.incoming.length ?? 0;
  const shown = SECTIONS.filter(
    (s) => s.id === 'people' || (s.id === 'wheel' ? !!capabilities?.features.wheel : mutualsOn) || s.id === current,
  );

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 }}>
      <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: spacing.lg }}>
        {shown.map((s) => {
          const active = s.id === current;
          const badge = s.id === 'mutuals' && incoming > 0 ? incoming : 0;
          return (
            <Pressable
              key={s.id}
              accessibilityRole="tab"
              aria-selected={active}
              accessibilityLabel={badge ? `${s.label}, ${badge} new connection ${badge === 1 ? 'request' : 'requests'}` : s.label}
              onPress={() => {
                if (!active) router.replace(s.href);
              }}
              hitSlop={8}
              testID={`section-${s.id}`}
              style={{ paddingVertical: spacing.xxs, borderBottomWidth: 2, borderBottomColor: active ? c.primaryText : 'transparent' }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <RNText
                  style={{
                    fontFamily: active ? fonts.displayBold : fonts.textSemibold,
                    fontSize: active ? 22 : 17,
                    color: active ? c.text : c.textSecondary,
                  }}
                >
                  {s.label}
                </RNText>
                {badge ? (
                  <View
                    style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <RNText style={{ fontFamily: fonts.textSemibold, fontSize: 11, color: c.onAccent }}>{badge}</RNText>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {right}
    </View>
  );
}
