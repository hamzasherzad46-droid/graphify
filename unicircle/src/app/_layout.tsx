import { useEffect } from 'react';
import { ActivityIndicator, Platform, useColorScheme, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif/400Regular';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { hydrate, useApp, useHydrated } from '@/store';
import { applyTheme, colors } from '@/lib/theme';
import { ToastHost } from '@/components/toast';
import { startSocial } from '@/lib/social';
import { ScreenEnter } from '@/components/screen-enter';

export default function RootLayout() {
  const hydrated = useHydrated();
  // UniCircle's serif for titles and big numbers. If it can't load, the app carries on without it.
  const [fontsLoaded, fontError] = useFonts({ InstrumentSerif_400Regular });
  const ready = hydrated && (fontsLoaded || !!fontError);
  const { appearance = 'system', profile } = useApp();
  const system = useColorScheme();
  const mode = appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance;
  // Swap the palette before anything below renders with it.
  applyTheme(mode);

  useEffect(() => {
    hydrate();
  }, []);
  // Friends and messages: connect once the saved data is loaded and there's an account to use.
  useEffect(() => {
    if (ready && profile.onboarded) startSocial();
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
            <Stack.Screen name="reminder" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          </Stack>
          <ToastHost />
        </View>
      )}
    </SafeAreaProvider>
  );
}
