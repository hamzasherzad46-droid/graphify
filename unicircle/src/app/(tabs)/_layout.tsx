import { Platform, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/store';
import { colors, shadow } from '@/lib/theme';
import type { IconName } from '@/components/ui';

const TABS: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', title: 'Today', icon: 'sunny-outline', iconActive: 'sunny' },
  { name: 'plan', title: 'Plan', icon: 'calendar-clear-outline', iconActive: 'calendar-clear' },
  { name: 'study', title: 'Study', icon: 'sparkles-outline', iconActive: 'sparkles' },
  { name: 'circle', title: 'Circle', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
  { name: 'campus', title: 'Campus', icon: 'compass-outline', iconActive: 'compass' },
];

export default function TabsLayout() {
  const { profile, threads, friendRequests } = useApp();
  const insets = useSafeAreaInsets();
  if (!profile.onboarded) return <Redirect href="/onboarding" />;
  const unread = threads.reduce((a, t) => a + t.unread, 0) + friendRequests.length;

  return (
    <Tabs
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.navy,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarLabelStyle: { fontSize: 11, lineHeight: 14, fontWeight: '700', marginTop: 2 },
        tabBarStyle: {
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: Math.max(insets.bottom, 14),
          height: 74,
          paddingTop: 6,
          paddingBottom: 6,
          borderRadius: 26,
          backgroundColor: colors.surface,
          borderTopWidth: 0,
          ...(shadow as object),
          ...(Platform.OS === 'web' ? { boxShadow: '0 10px 40px rgba(14,26,58,0.12)' } : {}),
        },
        tabBarItemStyle: { height: 62, paddingVertical: 4, justifyContent: 'center' },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarBadge: t.name === 'circle' && unread ? unread : undefined,
            tabBarBadgeStyle: { backgroundColor: colors.blue, fontSize: 10, fontWeight: '800' },
            tabBarIcon: ({ focused, color }) => (
              <View style={{ alignItems: 'center' }}>
                <Ionicons name={focused ? t.iconActive : t.icon} size={22} color={focused ? colors.navy : (color as string)} />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
