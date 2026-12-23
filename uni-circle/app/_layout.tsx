import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient } from '@/lib/queryClient';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { nextOnboardingStep, useProfile } from '@/features/profile/api';
import { Loading } from '@/components/ui';

/**
 * Root of the app. Decides which part the person can reach:
 *   signed out            → (auth)       sign-in screens
 *   signed in, not set up → (onboarding) birth year, uni, course, modules
 *   signed in and set up  → (tabs)       the main app
 * Screens outside the allowed group can't be opened at all.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <Gate />
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function Gate() {
  const { scheme, colors } = useTheme();
  const { session, ready } = useAuth();
  const profile = useProfile();

  const signedIn = !!session;
  const waitingForProfile = signedIn && profile.isPending;
  if (!ready || waitingForProfile) return <Loading />;

  // If the profile can't load (e.g. offline), stay in onboarding, which shows the error.
  const onboarded = signedIn && !!profile.data && nextOnboardingStep(profile.data) === 'done';

  // Screens opened from a tab get a title bar with a back button.
  const titleBar = {
    headerShown: true,
    headerStyle: { backgroundColor: colors.background },
    headerTintColor: colors.text,
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal',
  } as const;

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !onboarded}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="money/index" options={{ ...titleBar, title: 'Safe to spend' }} />
          <Stack.Screen name="money/item" options={{ ...titleBar, title: '', presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
