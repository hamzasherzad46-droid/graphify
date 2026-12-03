import { Stack } from 'expo-router';
import { useColors } from '../../ui/theme';

export default function OnboardingLayout() {
  const c = useColors();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }} />;
}
