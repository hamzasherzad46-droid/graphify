import { Stack } from 'expo-router';
import { useTheme } from '@/theme/ThemeProvider';

export const unstable_settings = { anchor: 'start' };

export default function OnboardingLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerTitle: '',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.accent,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="start" options={{ headerShown: false }} />
    </Stack>
  );
}
