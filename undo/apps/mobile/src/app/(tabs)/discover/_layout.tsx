import { Stack } from 'expo-router';
import { useColors } from '../../../ui/theme';

/** Discover holds three sections, switched at the top of each: People, Wheel and Mutuals. */
export default function DiscoverLayout() {
  const c = useColors();
  return <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: c.background } }} />;
}
