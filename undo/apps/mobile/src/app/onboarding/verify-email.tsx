import { useEffect, useState } from 'react';
import type { DevInboxDto, MeDto } from '@undo/shared';
import { errorMessage, get, post } from '../../lib/api';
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

  // Development only: email isn't connected, so read the code from the test inbox instead.
  async function showCode() {
    setError(null);
    try {
      const inbox = await get<DevInboxDto>('/v1/dev/inbox');
      const latest = inbox.messages.find((m) => /verification code/i.test(m.subject));
      const found = latest?.subject.match(/\b(\d{6})\b/)?.[1];
      if (!found) {
        setError('No code in the test inbox yet. Send a new code, then try again.');
        return;
      }
      setCode(found);
      setInfo(`Your code is ${found}. It’s filled in below.`);
    } catch (err) {
      setError(errorMessage(err));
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
      <StepHeader
        step="verify_email"
        title="Check your email"
        subtitle={
          capabilities?.email.testInbox
            ? `Email isn’t connected on this test server, so the 6-digit code for ${me.user.email} is kept here instead.`
            : `We sent a 6-digit code to ${me.user.email}.`
        }
      />
      {capabilities?.email.testInbox ? (
        <Button label="Show my code" kind="secondary" onPress={showCode} style={{ marginBottom: spacing.md }} testID="show-code" />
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
