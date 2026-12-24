import { useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Platform, Text, useColorScheme, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { hydrate, useApp, useHydrated } from '@/store';
import { applyTheme, colors, space, type } from '@/lib/theme';
import { ToastHost } from '@/components/toast';
import { reportError, startSocial } from '@/lib/social';
import { startBackup } from '@/lib/sync';
import { startGroups } from '@/lib/groups';
import { startPush } from '@/lib/push';
import { startFocusClock } from '@/lib/focus';
import { startCalendarSync } from '@/lib/calendar-sync';
import { checkMockTimes } from '@/lib/mock';
import { Button } from '@/components/ui';
import { ScreenEnter } from '@/components/screen-enter';

/** Errors already sent this session, so one fault repeating doesn't flood the server. */
const reported = new Set<string>();
function report(err: unknown, where: string) {
  const key = `${where}:${err instanceof Error ? err.message : String(err)}`;
  if (reported.has(key) || reported.size > 50) return;
  reported.add(key);
  reportError(err, where);
}

/** A screen that crashed: say so plainly, report it, and offer to try again. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => report(error, 'screen'), [error]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
      <Ionicons name="alert-circle-outline" size={40} color={colors.textMuted} />
      <Text style={[type.heading, { marginTop: space.md, textAlign: 'center' }]}>Something went wrong</Text>
      <Text style={[type.caption, { marginTop: 6, textAlign: 'center' }]}>We’ve been told about it. Your data is safe on this phone.</Text>
      <Button label="Try again" icon="refresh" onPress={() => retry()} style={{ marginTop: space.xl, alignSelf: 'stretch' }} />
    </View>
  );
}

export default function RootLayout() {
  const ready = useHydrated();
  const { appearance = 'system', profile } = useApp();
  const system = useColorScheme();
  const mode = appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance;
  // Swap the palette before anything below renders with it.
  applyTheme(mode);

  useEffect(() => {
    hydrate();
  }, []);
  // Crashes and unhandled errors are reported (message and where only) so they can be fixed.
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onError = (e: ErrorEvent) => report(e.error || e.message, 'window');
      const onRejection = (e: PromiseRejectionEvent) => report(e.reason, 'promise');
      window.addEventListener('error', onError);
      window.addEventListener('unhandledrejection', onRejection);
      return () => {
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
      };
    }
    const g = (globalThis as { ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void } }).ErrorUtils;
    if (!g) return;
    const previous = g.getGlobalHandler();
    g.setGlobalHandler((e, fatal) => {
      report(e, fatal ? 'fatal' : 'error');
      previous(e, fatal);
    });
  }, []);
  // Friends and messages: connect once the saved data is loaded and there's an account to use.
  useEffect(() => {
    if (ready && profile.onboarded) {
      startSocial();
      startGroups();
      startBackup();
      startPush();
      // The focus timer and mock exams keep time on every screen.
      startFocusClock(checkMockTimes);
      // A linked university timetable keeps itself up to date.
      startCalendarSync();
    }
  }, [ready, profile.onboarded]);
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.body.style.backgroundColor = colors.bg;
      document.documentElement.style.colorScheme = mode;
    }
  }, [mode]);

  return (
    <SafeAreaProvider>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      {!ready ? (
        <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : (
        // Keyed by mode so every screen re-renders with the new palette.
        <View key={mode} style={{ flex: 1, backgroundColor: colors.bg }}>
          <Stack screenLayout={({ route, children }) => <ScreenEnter name={route.name}>{children}</ScreenEnter>} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
            <Stack.Screen name="ask" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="record" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="add" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="class/[id]" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="flatmates/setup" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="money/setup" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="money/save" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="money/links" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="money/spend" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="money/balance" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="money/flow" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="plus" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="reminder" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="group/new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="group/info" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="breaks" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="focus" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="mock/new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          </Stack>
          <ToastHost />
        </View>
      )}
    </SafeAreaProvider>
  );
}
