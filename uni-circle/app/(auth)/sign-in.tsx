import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, ErrorText, Screen, TextField } from '@/components/ui';
import { friendlyAuthError, sendCode, universitiesForEmail } from '@/features/auth/api';
import { looksLikeEmail, normaliseEmail } from '@/features/auth/validation';
import { spacing } from '@/theme/tokens';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onContinue() {
    const clean = normaliseEmail(email);
    if (!looksLikeEmail(clean)) return setError('Enter your full university email address.');
    setBusy(true);
    setError(null);
    try {
      // Check the domain first so we can explain, instead of failing later.
      const unis = await universitiesForEmail(clean);
      if (unis.length === 0) {
        setError('That doesn’t look like a UK university email we support yet. Use your uni address (it usually ends in .ac.uk).');
        return;
      }
      await sendCode(clean);
      router.push({ pathname: '/verify', params: { email: clean } });
    } catch (e) {
      setError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button title="Send code" onPress={onContinue} loading={busy} />}>
      <View style={{ flex: 1, justifyContent: 'center', gap: spacing.lg }}>
        <View style={{ gap: spacing.sm }}>
          <AppText variant="title">Uni Circle</AppText>
          <AppText muted>Your week, your lectures, your people. Sign in with your university email.</AppText>
        </View>
        <TextField
          label="University email"
          value={email}
          onChangeText={(t) => {
            setEmail(t);
            setError(null);
          }}
          placeholder="you@uni.ac.uk"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={onContinue}
        />
        <ErrorText>{error}</ErrorText>
        <AppText variant="caption" muted>We’ll email you a 6-digit code. No password needed.</AppText>
      </View>
    </Screen>
  );
}
