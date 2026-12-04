import { useState } from 'react';
import { router } from 'expo-router';
import type { SessionDto } from '@undo/shared';
import { errorMessage, post } from '../../lib/api';
import { useSession } from '../../lib/session';
import { Button, Field, Header, Notice, Screen } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { spacing } from '../../ui/theme';

export default function SignIn() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const session = await post<SessionDto>('/v1/auth/login', { email, password });
      await signIn(session);
      router.replace('/');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Welcome back" onBack={() => goBack('/welcome')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        testID="email"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={submit}
        testID="password"
      />
      <Button label="Sign in" onPress={submit} loading={busy} style={{ marginTop: spacing.sm }} testID="submit-sign-in" />
      <Button label="Forgotten your password?" kind="ghost" onPress={() => router.push('/forgot-password')} style={{ marginTop: spacing.sm }} />
    </Screen>
  );
}
