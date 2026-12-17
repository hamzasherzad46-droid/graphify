import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetHeader } from '@/components/ui';
import { FriendsPanel } from '@/components/friends-panel';
import { CircleGate } from '@/components/verify-uni';
import { colors, space } from '@/lib/theme';

export default function Friends() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Friends" onClose={() => router.back()} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingTop: space.sm, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        <CircleGate>
          <FriendsPanel />
        </CircleGate>
      </ScrollView>
    </View>
  );
}
