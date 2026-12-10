import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { SessionProvider, useSession } from '../lib/session';
import { RealtimeProvider } from '../lib/realtime';
import { onNotificationOpen, registerServiceWorker, syncPush } from '../lib/push';
import { Button, Text } from '../ui/components';
import { Symbol } from '../ui/icons';
import { AppearanceProvider } from '../ui/appearance';
import { spacing, useColors } from '../ui/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, staleTime: 15_000, refetchOnWindowFocus: false } },
      }),
  );

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <AppearanceProvider>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <RealtimeProvider>
              <AppNavigator />
            </RealtimeProvider>
          </SessionProvider>
        </QueryClientProvider>
      </AppearanceProvider>
    </SafeAreaProvider>
  );
}

function AppNavigator() {
  const session = useSession();
  const c = useColors();

  useEffect(() => {
    if (session.status !== 'loading' || session.startupError) void SplashScreen.hideAsync().catch(() => undefined);
  }, [session.status, session.startupError]);

  // Web: the service worker shows notifications; tapping one while UNDO is open moves to its screen.
  useEffect(() => {
    void registerServiceWorker()?.catch(() => undefined);
    return onNotificationOpen((path) => router.push(path));
  }, []);
  const pushUserId = session.status === 'signed_in' && session.me?.nextStep === 'done' ? session.me.user.id : null;
  const vapidKey = session.capabilities?.push?.web ? session.capabilities.push.vapidPublicKey : null;
  useEffect(() => {
    if (pushUserId && vapidKey) void syncPush(vapidKey, pushUserId).catch(() => undefined);
  }, [pushUserId, vapidKey]);

  if (session.startupError) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.lg }}>
        <Symbol size={56} color={c.text} />
        <Text variant="displayS" style={{ textAlign: 'center' }}>
          We can’t reach UNDO right now
        </Text>
        <Text muted style={{ textAlign: 'center' }}>
          {session.startupError}
        </Text>
        <Button label="Try again" onPress={session.retryStartup} />
      </View>
    );
  }
  if (session.status === 'loading') return <View style={{ flex: 1, backgroundColor: c.background }} />;

  const signedIn = session.status === 'signed_in' && session.me !== null;
  const onboarded = signedIn && session.me?.nextStep === 'done';
  const isStaff = signedIn && !!session.me?.user.isStaff;

  return (
    <>
      <StatusBar style={c.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !onboarded}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="chat/[id]" />
          <Stack.Screen name="spark/[id]" />
          <Stack.Screen name="plan/[id]" />
          <Stack.Screen name="plans" />
          <Stack.Screen name="companion" />
          <Stack.Screen name="premium" />
          <Stack.Screen name="likes" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="connections" />
          <Stack.Screen name="connect/[code]" />
          <Stack.Screen name="intros" />
          <Stack.Screen name="introduce" />
          <Stack.Screen name="irl/new-plan" />
          <Stack.Screen name="irl/plan/[id]" />
          <Stack.Screen name="irl/chat/[id]" />
          {/* Older links to the Wheel and Mutuals, which now live inside Discover. */}
          <Stack.Screen name="wheel" />
          <Stack.Screen name="mutuals" />
          <Stack.Screen name="report" options={{ presentation: 'modal' }} />
          <Stack.Protected guard={isStaff}>
            <Stack.Screen name="moderation" />
          </Stack.Protected>
        </Stack.Protected>
      </Stack>
    </>
  );
}
