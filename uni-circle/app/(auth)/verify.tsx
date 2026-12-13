import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, ErrorText, Screen, TextField } from '@/components/ui';
import { friendlyAuthError, sendCode, verifyCode } from '@/features/auth/api';
import { cleanCode, isCompleteCode } from '@/features/auth/validation';
import { spacing } from '@/theme/tokens';

export default function Verify() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(value: string) {
    if (!email || !isCompleteCode(value)) return;
    setBusy(true);
    setError(null);
    try {
      await verifyCode(email, value);
      // Signed in: the root layout now moves us on automatically.
    } catch (e) {
      setError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!email) return;
    setError(null);
    try {
      await sendCode(email);
      setInfo('New code sent. Check your inbox (and junk folder).');
    } catch (e) {
      setError(friendlyAuthError(e));
    }
  }

  return (
    <Screen footer={<Button title="Verify" onPress={() => submit(code)} loading={busy} disabled={!isCompleteCode(code)} />}>
      <View style={{ flex: 1, justifyContent: 'center', gap: spacing.lg }}>
        <View style={{ gap: spacing.sm }}>
          <AppText variant="title">Check your email</AppText>
          <AppText muted>We sent a 6-digit code to {email}.</AppText>
        </View>
        <TextField
          label="Code"
          value={code}
          onChangeText={(t) => {
            const c = cleanCode(t);
            setCode(c);
            setError(null);
            if (isCompleteCode(c)) submit(c); // submit as soon as 6 digits are in
          }}
          placeholder="123456"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={7}
          autoFocus
        />
        <ErrorText>{error}</ErrorText>
        {info ? <AppText variant="caption" muted>{info}</AppText> : null}
        <View style={{ gap: spacing.sm }}>
          <Button title="Send a new code" variant="secondary" onPress={resend} />
          <Button title="Use a different email" variant="secondary" onPress={() => router.back()} />
        </View>
      </View>
    </Screen>
  );
}
