import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { PASSWORD_MIN_LENGTH, type SessionDto } from '@undo/shared';
import { errorMessage, fieldErrors, post } from '../../lib/api';
import { useSession } from '../../lib/session';
import { Button, Checkbox, Field, Header, Notice, Screen, Text } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { spacing, useColors } from '../../ui/theme';

export default function SignUp() {
  const c = useColors();
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const dateOfBirth = `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;

  async function submit() {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const session = await post<SessionDto>('/v1/auth/register', { email, password, dateOfBirth, acceptTerms: accepted });
      await signIn(session);
      router.replace('/');
    } catch (err) {
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Create your account" onBack={() => goBack('/welcome')} />
      {error && Object.keys(fields).length === 0 ? <Notice tone="danger">{error}</Notice> : null}
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        error={fields.email}
        testID="email"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short sentence works well.`}
        error={fields.password}
        testID="password"
      />
      <Text variant="caption" muted style={{ marginBottom: spacing.xxs }}>
        Date of birth
      </Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Field label="Day" value={day} onChangeText={setDay} keyboardType="number-pad" maxLength={2} placeholder="DD" testID="dob-day" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Month" value={month} onChangeText={setMonth} keyboardType="number-pad" maxLength={2} placeholder="MM" testID="dob-month" />
        </View>
        <View style={{ flex: 1.4 }}>
          <Field label="Year" value={year} onChangeText={setYear} keyboardType="number-pad" maxLength={4} placeholder="YYYY" testID="dob-year" />
        </View>
      </View>
      {fields.dateOfBirth ? (
        <Text variant="caption" color={c.danger} style={{ marginTop: -spacing.xs, marginBottom: spacing.md }}>
          {fields.dateOfBirth}
        </Text>
      ) : null}
      <Text variant="caption" muted style={{ marginBottom: spacing.md }}>
        You must be 18 or over. We use your date of birth to check this and to show your age on your profile; your
        date of birth itself is never shown to anyone.
      </Text>
      <Checkbox
        label="I accept the Terms and Privacy Notice"
        checked={accepted}
        onChange={setAccepted}
        testID="accept-terms"
      />
      {fields.acceptTerms ? (
        <Text variant="caption" color={c.danger}>
          {fields.acceptTerms}
        </Text>
      ) : null}
      <Text variant="caption" muted style={{ marginBottom: spacing.lg }}>
        The Terms and Privacy Notice are still being written with a lawyer. They’ll be here before UNDO opens to the
        public.
      </Text>
      <Button label="Create account" onPress={submit} loading={busy} testID="submit-sign-up" />
    </Screen>
  );
}
