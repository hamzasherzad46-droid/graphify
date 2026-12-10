import { useState } from 'react';
import { Pressable, View, type ColorValue } from 'react-native';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConnectionsDto, MatchDto } from '@undo/shared';
import { get } from '../../lib/api';
import { keys } from '../../lib/cache';
import { wasMatchShown } from '../../lib/match-moments';
import { useRealtimeEvent } from '../../lib/realtime';
import { useSession } from '../../lib/session';
import { Text } from '../../ui/components';
import { Icon, type IconName } from '../../ui/icons';
import { fonts, radii, spacing, useColors } from '../../ui/theme';

export default function TabsLayout() {
  const c = useColors();
  const { capabilities } = useSession();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<MatchDto | null>(null);
  const qc = useQueryClient();
  const mutualsOn = !!capabilities?.features.mutuals;
  const f = capabilities?.features;
  const irlOn = !!(f?.irlEvents || f?.irlPlans || f?.blindDate);
  // Shared with the Connections screen; drives the badge for new connection requests.
  const connections = useQuery({
    queryKey: keys.connections,
    queryFn: () => get<ConnectionsDto>('/v1/connections'),
    enabled: mutualsOn,
  });
  const incoming = connections.data?.incoming.length ?? 0;

  // Someone liked you back while you were elsewhere in the app.
  useRealtimeEvent((event) => {
    if (event.type === 'connections.changed') void qc.invalidateQueries({ queryKey: keys.connections });
    if (event.type === 'match.created') {
      const { match } = event;
      // Give the discovery screen a moment to claim a match made by this member's own like.
      setTimeout(() => {
        if (wasMatchShown(match.matchId)) return;
        setToast(match);
        setTimeout(() => setToast((t) => (t?.matchId === match.matchId ? null : t)), 6000);
      }, 1000);
    }
  });

  const icon = (name: IconName) =>
    function TabIcon({ color }: { color: ColorValue }) {
      return <Icon name={name} color={typeof color === 'string' ? color : c.textSecondary} />;
    };

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: c.primaryText,
          tabBarInactiveTintColor: c.textSecondary,
          tabBarStyle: {
            backgroundColor: c.background,
            borderTopColor: c.border,
            // Room for a 28 pt icon row and a 16 pt label inside the item's own padding.
            height: 64 + insets.bottom,
            paddingTop: 4,
            paddingBottom: insets.bottom + 4,
          },
          tabBarLabelStyle: { fontFamily: fonts.textSemibold, fontSize: 12, lineHeight: 16 },
          sceneStyle: { backgroundColor: c.background },
        }}
      >
        {/* Discover holds People, the Wheel and Mutuals, switched at the top (see DiscoverSwitch). */}
        <Tabs.Screen
          name="discover"
          options={{
            title: 'Discover',
            tabBarIcon: icon('compass'),
            href: capabilities?.features.discovery === false ? null : undefined,
            tabBarBadge: incoming > 0 ? incoming : undefined,
            tabBarBadgeStyle: { backgroundColor: c.accent, color: c.onAccent, fontFamily: fonts.textSemibold, fontSize: 11 },
          }}
        />
        <Tabs.Screen name="chats" options={{ title: 'Matches', tabBarIcon: icon('chat'), href: capabilities?.features.messaging === false ? null : undefined }} />
        {/* IRL holds Events, Plans and Blind date, switched at the top. */}
        <Tabs.Screen name="irl" options={{ title: 'IRL', tabBarIcon: icon('pin'), href: irlOn ? undefined : null }} />
        <Tabs.Screen name="right-now" options={{ title: 'Right Now', tabBarIcon: icon('bolt'), href: capabilities?.features.rightNow ? undefined : null }} />
        <Tabs.Screen name="you" options={{ title: 'Profile', tabBarIcon: icon('user') }} />
      </Tabs>
      {toast ? <MatchToast match={toast} onDismiss={() => setToast(null)} /> : null}
    </View>
  );
}

function MatchToast({ match, onDismiss }: { match: MatchDto; onDismiss: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`New match with ${match.other.displayName}. Open chat.`}
      onPress={() => {
        onDismiss();
        router.push(`/chat/${match.conversationId}`);
      }}
      style={{
        position: 'absolute',
        top: insets.top + spacing.sm,
        left: spacing.md,
        right: spacing.md,
        backgroundColor: c.text,
        borderRadius: radii.card,
        padding: spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        maxWidth: 528,
        alignSelf: 'center',
      }}
    >
      <Icon name="heart" color={c.accent} filled />
      <Text color={c.background} style={{ flex: 1 }}>
        It’s mutual with {match.other.displayName}. Say hello.
      </Text>
    </Pressable>
  );
}
