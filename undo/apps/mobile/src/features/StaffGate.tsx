import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking, Platform, Share, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { create as createQr } from 'qrcode';
import type { StaffRecoveryCodesDto, StaffTwoStepDto, StaffTwoStepSetupDto } from '@undo/shared';
import { ApiError, errorMessage, fieldErrors, get, post } from '../lib/api';
import { Button, Field, Header, Loading, Notice, Screen, Text } from '../ui/components';
import { goBack } from './navigation';
import { radii, spacing, useColors } from '../ui/theme';

export const STAFF_TWO_STEP_KEY = ['staff', 'two-step'] as const;

/**
 * Wraps every staff screen. Staff confirm a code from an authenticator app (as well as their
 * password) on each new session and every 12 hours, before any staff tool loads.
 */
export function StaffGate({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const state = useQuery({
    queryKey: STAFF_TWO_STEP_KEY,
    queryFn: () => get<StaffTwoStepDto>('/v1/staff/two-step'),
    refetchInterval: 5 * 60 * 1000,
  });
  const [codes, setCodes] = useState<string[] | null>(null);

  // If a staff request is refused because the check has run out, show the check again.
  useEffect(
    () =>
      qc.getQueryCache().subscribe((event) => {
        const err = event.query.state.error;
        if (event.type === 'updated' && err instanceof ApiError && err.code.startsWith('staff_two_step')) {
          void qc.invalidateQueries({ queryKey: STAFF_TWO_STEP_KEY });
        }
      }),
    [qc],
  );

  if (state.isLoading) return <Loading />;
  if (state.error) {
    return (
      <Screen>
        <Header title="Staff tools" onBack={() => goBack()} />
        <Notice tone="danger">{errorMessage(state.error)}</Notice>
      </Screen>
    );
  }
  const s = state.data!;
  if (codes) return <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />;
  if (s.required && !s.setUp) {
    return (
      <SetUp
        onDone={(c) => {
          setCodes(c);
          void qc.invalidateQueries({ queryKey: STAFF_TWO_STEP_KEY });
        }}
      />
    );
  }
  if (s.required && !s.verified) return <Verify onDone={() => void qc.invalidateQueries({ queryKey: STAFF_TWO_STEP_KEY })} />;
  return <>{children}</>;
}

function SetUp({ onDone }: { onDone: (codes: string[]) => void }) {
  const c = useColors();
  const [password, setPassword] = useState('');
  const [setup, setSetup] = useState<StaffTwoStepSetupDto | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function start() {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      setSetup(await post<StaffTwoStepSetupDto>('/v1/staff/two-step/setup', { password }));
      setPassword('');
    } catch (err) {
      setFields(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const res = await post<StaffRecoveryCodesDto>('/v1/staff/two-step/confirm', { code: code.trim() });
      onDone(res.recoveryCodes);
    } catch (err) {
      setFields(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Set up two-step sign-in" onBack={() => goBack()} />
      <Text muted style={{ marginBottom: spacing.lg }}>
        Staff tools show reports and private evidence, so they need a second step as well as your password: a code from an
        authenticator app (for example Google Authenticator, Microsoft Authenticator or 1Password) on your phone.
      </Text>
      {error && !Object.keys(fields).length ? <Notice tone="danger">{error}</Notice> : null}
      {!setup ? (
        <>
          <Field
            label="Your password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            error={fields.password}
            testID="two-step-password"
            onSubmitEditing={() => void start()}
          />
          <Button label="Continue" onPress={() => void start()} loading={busy} disabled={!password} testID="two-step-start" />
        </>
      ) : (
        <>
          <Text variant="title" style={{ marginBottom: spacing.sm }}>
            1. Add UNDO Staff to your authenticator app
          </Text>
          <Text muted style={{ marginBottom: spacing.md }}>
            Scan the code with the app, or enter the key by hand (time-based).
          </Text>
          <View style={{ alignItems: 'center', marginBottom: spacing.md }}>
            <QrCode value={setup.otpauthUrl} />
          </View>
          <View style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, marginBottom: spacing.sm }}>
            <Text variant="caption" muted>
              Key
            </Text>
            <Text selectable testID="two-step-secret" style={{ fontVariant: ['tabular-nums'], letterSpacing: 1 }}>
              {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
            </Text>
          </View>
          {Platform.OS !== 'web' ? (
            <Button
              label="Open in authenticator app"
              kind="secondary"
              onPress={() => void Linking.openURL(setup.otpauthUrl).catch(() => setError('No authenticator app opened. Enter the key by hand.'))}
              style={{ marginBottom: spacing.lg }}
            />
          ) : (
            <View style={{ height: spacing.lg }} />
          )}
          <Text variant="title" style={{ marginBottom: spacing.sm }}>
            2. Enter the 6-digit code it shows
          </Text>
          <Field
            label="Code"
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            error={fields.code}
            testID="two-step-code"
            onSubmitEditing={() => void confirm()}
          />
          <Button label="Turn on two-step sign-in" onPress={() => void confirm()} loading={busy} disabled={code.length !== 6} testID="two-step-confirm" />
        </>
      )}
    </Screen>
  );
}

function QrCode({ value, size = 200 }: { value: string; size?: number }) {
  const quiet = 4;
  const { cells, path } = useMemo(() => {
    const m = createQr(value, { errorCorrectionLevel: 'M' }).modules;
    let d = '';
    for (let y = 0; y < m.size; y++) {
      for (let x = 0; x < m.size; x++) if (m.data[y * m.size + x]) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }
    return { cells: m.size + quiet * 2, path: d };
  }, [value]);
  return (
    <View accessibilityLabel="QR code for your authenticator app" testID="two-step-qr" style={{ borderRadius: radii.card, overflow: 'hidden' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${cells} ${cells}`}>
        <Rect x={0} y={0} width={cells} height={cells} fill="#FFFFFF" />
        <Path d={path} fill="#000000" />
      </Svg>
    </View>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const c = useColors();
  const [copied, setCopied] = useState(false);
  const text = `UNDO staff recovery codes (each works once):\n${codes.join('\n')}`;

  async function keep() {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => undefined);
    } else {
      await Share.share({ message: text }).catch(() => undefined);
    }
  }

  return (
    <Screen>
      <Header title="Save your recovery codes" />
      <Notice tone="success">Two-step sign-in is on.</Notice>
      <Text muted style={{ marginBottom: spacing.md }}>
        If you lose your phone, each of these codes lets you in once. Keep them somewhere safe, such as a password manager.
        They won’t be shown again.
      </Text>
      <View
        testID="recovery-codes"
        style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, marginBottom: spacing.md, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}
      >
        {codes.map((code) => (
          <Text key={code} selectable style={{ width: '45%', fontVariant: ['tabular-nums'], letterSpacing: 1 }}>
            {code}
          </Text>
        ))}
      </View>
      <Button
        label={copied ? 'Copied' : Platform.OS === 'web' ? 'Copy codes' : 'Save or share codes'}
        kind="secondary"
        icon={copied ? 'check' : undefined}
        onPress={() => void keep()}
        style={{ marginBottom: spacing.sm }}
      />
      <Button label="I’ve saved them" onPress={onDone} testID="recovery-saved" />
    </Screen>
  );
}

function Verify({ onDone }: { onDone: () => void }) {
  const [recovery, setRecovery] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await post('/v1/staff/two-step/verify', recovery ? { recoveryCode: value.trim() } : { code: value.trim() });
      onDone();
    } catch (err) {
      const f = fieldErrors(err);
      setError(f.code ?? f.recoveryCode ?? errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Staff sign-in" onBack={() => goBack()} />
      <Text muted style={{ marginBottom: spacing.lg }}>
        {recovery
          ? 'Enter one of the recovery codes you saved when you set up two-step sign-in. Each code works once.'
          : 'Enter the 6-digit code from your authenticator app. You’ll be asked again on a new device and every 12 hours.'}
      </Text>
      <Field
        label={recovery ? 'Recovery code' : 'Code'}
        value={value}
        onChangeText={(t) => setValue(recovery ? t : t.replace(/\D/g, '').slice(0, 6))}
        keyboardType={recovery ? 'default' : 'number-pad'}
        autoComplete={recovery ? 'off' : 'one-time-code'}
        autoCapitalize="none"
        error={error ?? undefined}
        testID="two-step-verify-code"
        onSubmitEditing={() => void submit()}
      />
      <Button
        label="Continue"
        onPress={() => void submit()}
        loading={busy}
        disabled={recovery ? value.trim().length < 10 : value.length !== 6}
        testID="two-step-verify"
      />
      <Button
        label={recovery ? 'Use a code from the app instead' : 'Use a recovery code instead'}
        kind="ghost"
        onPress={() => {
          setRecovery(!recovery);
          setValue('');
          setError(null);
        }}
        style={{ marginTop: spacing.sm }}
      />
      <Text variant="caption" muted style={{ marginTop: spacing.lg }}>
        Lost your phone and your recovery codes? Ask an admin to reset two-step sign-in for you.
      </Text>
    </Screen>
  );
}
