import { useEffect, useRef } from 'react';
import { Animated, Platform, useWindowDimensions, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/store';
import { colors, shadow } from '@/lib/theme';
import type { IconName } from '@/components/ui';
import { TabEnter } from '@/components/screen-enter';

const TABS: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', title: 'Today', icon: 'sunny-outline', iconActive: 'sunny' },
  { name: 'plan', title: 'Plan', icon: 'calendar-clear-outline', iconActive: 'calendar-clear' },
  { name: 'study', title: 'Study', icon: 'sparkles-outline', iconActive: 'sparkles' },
  { name: 'circle', title: 'Circle', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
  { name: 'money', title: 'Money', icon: 'wallet-outline', iconActive: 'wallet' },
  { name: 'campus', title: 'Campus', icon: 'compass-outline', iconActive: 'compass' },
];

export default function TabsLayout() {
  const { profile, threads, friendRequests } = useApp();
  const insets = useSafeAreaInsets();
  // Six tabs share the bar: on narrow phones the labels tighten slightly so "Campus" never gets cut off.
  const width = useWindowDimensions().width;
  const narrow = width < 380;
  if (!profile.onboarded) return <Redirect href="/onboarding" />;
  const unread = threads.reduce((a, t) => a + t.unread, 0) + friendRequests.length;

  return (
    <Tabs
      screenLayout={({ navigation, children }) => <TabEnter navigation={navigation}>{children}</TabEnter>}
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarLabelStyle: { fontSize: width < 350 ? 10 : narrow ? 11.5 : 12.5, lineHeight: 16, fontWeight: '700', marginTop: 2, letterSpacing: width < 350 ? -0.3 : narrow ? -0.1 : 0 },
        tabBarStyle: {
          position: 'absolute',
          left: narrow ? 8 : 12,
          right: narrow ? 8 : 12,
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
        tabBarItemStyle: { height: 62, paddingVertical: 4, paddingHorizontal: 0, justifyContent: 'center' },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarBadge: t.name === 'circle' && unread ? unread : undefined,
            tabBarBadgeStyle: { backgroundColor: colors.blue, fontSize: 11, fontWeight: '800' },
            tabBarIcon: ({ focused, color }) => <TabIcon focused={focused} icon={focused ? t.iconActive : t.icon} color={focused ? colors.ink : (color as string)} />,
          }}
        />
      ))}
    </Tabs>
  );
}

/** A soft pill grows behind the tab you're on, and the icon gives a small lift. */
function TabIcon({ focused, icon, color }: { focused: boolean; icon: IconName; color: string }) {
  const v = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: focused ? 1 : 0, useNativeDriver: Platform.OS !== 'web', speed: 16, bounciness: 9 }).start();
  }, [focused, v]);
  return (
    <View style={{ width: 52, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: 52,
          height: 30,
          borderRadius: 15,
          backgroundColor: colors.lavenderSoft,
          opacity: v,
          transform: [{ scaleX: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
        }}
      />
      <Animated.View style={{ transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] }}>
        <Ionicons name={icon} size={21} color={color} />
      </Animated.View>
    </View>
  );
}
