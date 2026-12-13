import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Card, ChoiceRow, ErrorText, Screen } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { signOut } from '@/features/auth/api';
import { useProfile } from '@/features/profile/api';
import { useTheme, type ThemePreference } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'Match my phone' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function Profile() {
  const { session } = useAuth();
  const profile = useProfile().data?.profile;
  const { preference, setPreference } = useTheme();
  const [error, setError] = useState<string | null>(null);

  return (
    <Screen scroll>
      <AppText variant="title">{profile?.display_name ?? 'Profile'}</AppText>
      <Card>
        <AppText muted>{session?.user.email}</AppText>
        <AppText>{[profile?.course, profile?.year ? `Year ${profile.year}` : null].filter(Boolean).join(' · ')}</AppText>
      </Card>

      <View style={{ gap: spacing.sm }}>
        <AppText variant="heading">Theme</AppText>
        {THEMES.map((t) => (
          <ChoiceRow key={t.value} title={t.label} selected={preference === t.value} onPress={() => setPreference(t.value)} />
        ))}
      </View>

      <ErrorText>{error}</ErrorText>
      <Button
        title="Sign out"
        variant="secondary"
        onPress={() => signOut().catch(() => setError('Couldn’t sign out. Try again.'))}
      />
    </Screen>
  );
}
