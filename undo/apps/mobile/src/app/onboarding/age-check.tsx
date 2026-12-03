import { useState } from 'react';
import { AGE_CONFIRMATION_PHRASE, type MeDto } from '@undo/shared';
import { errorMessage, post } from '../../lib/api';
import { useSession } from '../../lib/session';
import { Button, Field, Notice, Screen, Text } from '../../ui/components';
import { goToNextStep, StepHeader } from '../../features/onboarding';
import { spacing } from '../../ui/theme';

interface AgeCheckStart {
  checkId: string;
  provider: string;
  highlyEffective: boolean;
  label: string;
}

export default function AgeCheck() {
  const { setMe, capabilities } = useSession();
  const [check, setCheck] = useState<AgeCheckStart | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      setCheck(await post<AgeCheckStart>('/v1/age/checks'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!check) return;
    setBusy(true);
    setError(null);
    try {
      const me = await post<MeDto>(`/v1/age/checks/${check.checkId}/development-confirm`, { confirmation });
      setMe(me);
      goToNextStep(me);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const development = capabilities?.ageAssurance.provider === 'development';

  return (
    <Screen>
      <StepHeader
        step="age_check"
        title="Confirm you’re 18 or over"
        subtitle="UNDO is strictly for adults. Everyone completes an age check before they can see or message anyone."
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {development ? (
        <>
          <Notice tone="warning">
            Development age check — not a real verification. This server has no age assurance provider connected,
            so it only re-checks the date of birth you entered. Before launch this step is replaced by a certified
            provider (for example facial age estimation or a digital ID check). We will keep only the result, never
            images or documents.
          </Notice>
          {!check ? (
            <Button label="Start age check" onPress={start} loading={busy} testID="start-age-check" />
          ) : (
            <>
              <Text style={{ marginBottom: spacing.sm }}>
                Type <Text variant="title">{AGE_CONFIRMATION_PHRASE}</Text> to confirm.
              </Text>
              <Field label="Confirmation" value={confirmation} onChangeText={setConfirmation} autoCapitalize="none" testID="age-confirmation" />
              <Button label="Confirm" onPress={confirm} loading={busy} disabled={confirmation.trim() !== AGE_CONFIRMATION_PHRASE} testID="confirm-age" />
            </>
          )}
        </>
      ) : (
        <Notice tone="danger">Age verification is not available on this server yet, so new accounts cannot continue.</Notice>
      )}
    </Screen>
  );
}
