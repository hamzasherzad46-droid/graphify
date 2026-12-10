import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Platform, View } from 'react-native';
import { AGE_CONFIRMATION_PHRASE, type AgeCheckStartDto, type AgeCheckStateDto, type MeDto } from '@undo/shared';
import { ApiError, errorMessage, get, post } from '../../lib/api';
import { useSession } from '../../lib/session';
import { Button, Field, Notice, Screen, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { goToNextStep, StepHeader } from '../../features/onboarding';
import { spacing, useColors } from '../../ui/theme';

/** While Stripe is still checking: ask again this often, this many times, then let the person ask. */
const POLL_MS = 3000;
const POLL_TIMES = 20;

export default function AgeCheck() {
  const { capabilities } = useSession();
  const provider = capabilities?.ageAssurance.provider;
  return (
    <Screen>
      <StepHeader
        step="age_check"
        title="Confirm you’re 18 or over"
        subtitle="UNDO is strictly for adults. Everyone completes an age check before they can see or message anyone."
      />
      {provider === 'stripe_identity' ? (
        <StripeCheck testMode={!!capabilities?.ageAssurance.testMode} />
      ) : provider === 'development' ? (
        <DevelopmentCheck />
      ) : (
        <Notice tone="danger">Age verification is not available on this server yet, so new accounts cannot continue.</Notice>
      )}
    </Screen>
  );
}

/** A photo ID matched to a live selfie, on Stripe’s page. */
function StripeCheck({ testMode }: { testMode: boolean }) {
  const c = useColors();
  const { setMe, signOut } = useSession();
  const [state, setState] = useState<AgeCheckStateDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const polls = useRef(0);
  const away = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const s = await get<AgeCheckStateDto>('/v1/age/checks/latest');
      setError(null);
      if (s.status === 'passed') {
        setMe(s.me);
        goToNextStep(s.me);
        return;
      }
      setState(s);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'underage') setClosed(err.message);
      else setError(errorMessage(err));
    }
  }, [setMe]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Back from Stripe's page in the phone's browser: see how it went.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && away.current) {
        away.current = false;
        polls.current = 0;
        void refresh();
      }
    });
    return () => sub.remove();
  }, [refresh]);

  // Stripe is still checking: ask again for a while.
  useEffect(() => {
    if (state?.status !== 'processing' || polls.current >= POLL_TIMES) return;
    const timer = setTimeout(() => {
      polls.current += 1;
      void refresh();
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [state, refresh]);

  async function begin() {
    setBusy(true);
    setError(null);
    try {
      const check = await post<AgeCheckStartDto>('/v1/age/checks');
      if (!check.url) throw new Error('The age check didn’t start. Try again.');
      if (Platform.OS === 'web') {
        window.location.assign(check.url);
        return;
      }
      away.current = true;
      await Linking.openURL(check.url);
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'already_verified' || err.code === 'check_processing')) {
        polls.current = 0;
        await refresh();
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  if (closed) {
    return (
      <View style={{ gap: spacing.lg }}>
        <Notice tone="danger">{closed}</Notice>
        <Button label="OK" onPress={() => void signOut({ skipServer: true })} testID="age-closed-ok" />
      </View>
    );
  }
  if (!state && !error) {
    return <ActivityIndicator color={c.primary} style={{ marginTop: spacing.xl }} />;
  }

  const status = state?.status ?? 'none';
  const processing = status === 'processing';
  const label = status === 'waiting' ? 'Continue on Stripe' : status === 'retry' || status === 'error' ? 'Try again' : 'Verify with Stripe';

  return (
    <View style={{ gap: spacing.lg }}>
      {testMode ? (
        <Notice tone="warning">
          Test mode: this copy of UNDO uses Stripe’s test mode, so no real ID is checked and nothing is charged.
        </Notice>
      ) : null}

      {processing ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }} testID="age-processing">
          <ActivityIndicator color={c.primary} />
          <Text style={{ flex: 1 }}>Stripe is checking your ID. This usually takes a minute or two.</Text>
        </View>
      ) : null}
      {status === 'waiting' ? <Notice>You haven’t finished the check on Stripe’s page yet.</Notice> : null}
      {(status === 'retry' || status === 'error') && state?.message ? (
        <Notice tone="warning">
          <Text testID="age-retry-message">{state.message}</Text>
        </Notice>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      {!processing ? (
        <View style={{ gap: spacing.md }}>
          <Point icon="user" text="You’ll need a passport, driving licence or national ID card with your photo on it." />
          <Point
            icon="shield"
            text="On Stripe’s secure page you photograph your ID with your camera and take a selfie. Stripe checks the ID is genuine and that the selfie matches it."
          />
          <Point
            icon="check"
            text="UNDO receives only the result and the date of birth on your ID. Your profile shows your age, never your date of birth. The photos go to Stripe, not to UNDO."
          />
        </View>
      ) : null}

      {processing ? (
        polls.current >= POLL_TIMES ? (
          <Button
            label="Check again"
            kind="secondary"
            onPress={() => {
              polls.current = 0;
              void refresh();
            }}
            testID="age-check-again"
          />
        ) : null
      ) : (
        <Button label={label} onPress={begin} loading={busy} testID="start-age-check" />
      )}
    </View>
  );
}

function Point({ icon, text }: { icon: 'user' | 'shield' | 'check'; text: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <Icon name={icon} size={22} color={c.primaryText} />
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}

/** The stand-in for local work and test copies: re-confirms the date of birth typed at sign-up. */
function DevelopmentCheck() {
  const { setMe } = useSession();
  const [check, setCheck] = useState<AgeCheckStartDto | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      setCheck(await post<AgeCheckStartDto>('/v1/age/checks'));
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

  return (
    <>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Notice tone="warning">
        Development age check — not a real verification. This server has no age check provider connected, so it only
        re-checks the date of birth you entered. A real check (a photo ID matched to a selfie, by Stripe) replaces this step
        before launch. We will keep only the result, never images or documents.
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
  );
}
