import { useState } from 'react';
import { router } from 'expo-router';
import { PASSWORD_MIN_LENGTH } from '@undo/shared';
import { errorMessage, fieldErrors, post } from '../../lib/api';
import { Button, Field, Header, Notice, Screen, Text } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { spacing } from '../../ui/theme';

export default function ForgotPassword() {
  const [stage, setStage] = useState<'request' | 'reset' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function request() {
    setBusy(true);
    setError(null);
    try {
      const res = await post<{ message: string }>('/v1/auth/password/forgot', { email });
      setMessage(res.message);
      setStage('reset');
    } catch (err) {
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const res = await post<{ message: string }>('/v1/auth/password/reset', { email, code, newPassword: password });
      setMessage(res.message);
      setStage('done');
    } catch (err) {
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Reset your password" onBack={() => goBack('/welcome')} />
      {error && Object.keys(fields).length === 0 ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}
      {stage === 'request' ? (
        <>
          <Text muted style={{ marginBottom: spacing.lg }}>
            Enter your email and we’ll send you a 6-digit code.
          </Text>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" error={fields.email} />
          <Button label="Send code" onPress={request} loading={busy} />
        </>
      ) : stage === 'reset' ? (
        <>
          <Field label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} error={fields.code} />
          <Field
            label="New password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
            error={fields.newPassword}
          />
          <Button label="Change password" onPress={reset} loading={busy} />
        </>
      ) : (
        <Button label="Sign in" onPress={() => router.replace('/sign-in')} />
      )}
    </Screen>
  );
}
