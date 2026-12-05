import { Stack } from 'expo-router';
import { useColors } from '../../ui/theme';
import { StaffGate } from '../../features/StaffGate';

export default function ModerationLayout() {
  const c = useColors();
  return (
    <StaffGate>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }} />
    </StaffGate>
  );
}
