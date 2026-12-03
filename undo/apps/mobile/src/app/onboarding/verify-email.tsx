import { useEffect, useState } from 'react';
import type { MeDto } from '@undo/shared';
import { errorMessage, post } from '../../lib/api';
import { useMe, useSession } from '../../lib/session';
import { Button, Field, Notice, Screen } from '../../ui/components';
import { goToNextStep, StepHeader } from '../../features/onboarding';
import { spacing } from '../../ui/theme';

export default function VerifyEmail() {
  const me = useMe();
  const { setMe, signOut, capabilities } = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(60);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      const next = await post<MeDto>('/v1/auth/email/verify', { code });
      setMe(next);
      goToNextStep(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      await post('/v1/auth/email/resend');
      setInfo('A new code is on its way.');
      setCooldown(60);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Screen>
      <StepHeader step="verify_email" title="Check your email" subtitle={`We sent a 6-digit code to ${me.user.email}.`} />
      {capabilities && !capabilities.email.deliversRealEmail ? (
        <Notice tone="warning">
          This is a development server: emails are printed in the API server’s log instead of being sent. Copy the
          code from there.
        </Notice>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {info ? <Notice tone="success">{info}</Notice> : null}
      <Field
        label="6-digit code"
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        testID="code"
      />
      <Button label="Verify email" onPress={verify} loading={busy} disabled={code.length !== 6} testID="verify" />
      <Button
        label={cooldown > 0 ? `Send a new code in ${cooldown}s` : 'Send a new code'}
        kind="ghost"
        onPress={resend}
        disabled={cooldown > 0}
        style={{ marginTop: spacing.sm }}
      />
      <Button label="Use a different email (sign out)" kind="ghost" onPress={() => void signOut()} />
    </Screen>
  );
}
