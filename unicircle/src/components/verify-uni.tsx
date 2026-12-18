/**
 * Proving which university you're at: a 6-digit code sent to your university email. Circle (people,
 * friends, messages, flatmates) is only for students at your own university, and the server only
 * lets you in once the code is right.
 */
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Input, Row } from './ui';
import { useApp } from '@/store';
import { checkVerify, socialAvailable, startVerify } from '@/lib/social';
import { showToast } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';

/** Circle needs a confirmed university email (once the server sends codes), and an account in good standing. */
export function useNeedsVerify() {
  const s = useApp();
  return socialAvailable && (!!s.account?.suspended || (!!s.account?.codesOn && !s.account.verified));
}

/** Shows `children` once the student's university is confirmed, and the email step until then. */
export function CircleGate({ children }: { children: React.ReactNode }) {
  return useNeedsVerify() ? <VerifyUni /> : <>{children}</>;
}

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.');

export function VerifyUni() {
  const s = useApp();
  if (s.account?.suspended) return <Suspended />;
  return <VerifyEmail />;
}

/** After reports, an account is paused until someone at UniCircle looks. */
function Suspended() {
  return (
    <View style={{ marginHorizontal: space.xl, marginTop: space.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.xl }}>
      <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: colors.dangerSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="pause-circle-outline" size={24} color={colors.danger} />
      </View>
      <Text style={[type.subheading, { marginTop: space.lg }]}>Your account is suspended</Text>
      <Text style={[type.caption, { marginTop: 6, lineHeight: 21 }]}>
        After reports about your account, you can’t find or message other students for now. The rest of UniCircle still works. If you think this is a mistake, tell us.
      </Text>
      <Button label="Contact us" icon="mail-outline" variant="secondary" style={{ marginTop: space.lg }} onPress={() => router.push('/support')} />
    </View>
  );
}

function VerifyEmail() {
  const s = useApp();
  const uni = s.profile.university;
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [emailUni, setEmailUni] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const codeBox = useRef<ComponentRef<typeof TextInput>>(null);

  const send = async () => {
    const e = email.trim();
    if (!e || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await startVerify(e);
      setEmailUni(r.university);
      setCode('');
      setStep('code');
      setTimeout(() => codeBox.current?.focus(), 150);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (value = code) => {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError('');
    try {
      const back = await checkVerify(value);
      showToast(
        back
          ? { title: 'Welcome back', body: 'You’re signed in. Your friends and messages are here.', icon: 'checkmark-circle' }
          : { title: 'You’re verified', body: `Welcome to ${emailUni || uni} on UniCircle.`, icon: 'checkmark-circle' },
      );
    } catch (err) {
      setError(message(err));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const moving = emailUni && emailUni !== uni;

  return (
    <View style={{ marginHorizontal: space.xl, marginTop: space.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.xl }}>
      <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: colors.lavenderSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={step === 'email' ? 'shield-checkmark-outline' : 'mail-unread-outline'} size={24} color={colors.lavenderInk} />
      </View>

      {step === 'email' ? (
        <>
          <Text style={[type.subheading, { marginTop: space.lg }]}>{uni ? `Confirm you’re at ${uni}` : 'Confirm your university'}</Text>
          <Text style={[type.caption, { marginTop: 6, lineHeight: 21 }]}>
            Circle is only for students at your university. Enter your university email and we’ll send you a 6-digit code.
          </Text>
          <View style={{ marginTop: space.lg }}>
            <Input
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                setError('');
              }}
              onSubmitEditing={send}
              placeholder="Your university email"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="send"
              accessibilityLabel="Your university email"
              style={{ marginBottom: 0 }}
            />
          </View>
          {error ? <ErrorText text={error} /> : null}
          <Button label={busy ? 'Sending…' : 'Send code'} icon="paper-plane-outline" onPress={send} disabled={busy || !email.trim()} style={{ marginTop: error ? space.md : 0 }} />
          <Row gap={6} style={{ marginTop: space.lg, alignItems: 'flex-start' }}>
            <Ionicons name="lock-closed-outline" size={13} color={colors.textFaint} style={{ marginTop: 3 }} />
            <Text style={[type.caption, { flex: 1, fontSize: 13, lineHeight: 19 }]}>
              Your email is only used to send the code. Nobody else sees it. Used UniCircle on another phone? Use the same email and your friends and messages come back.
            </Text>
          </Row>
          <Text style={[type.caption, { fontSize: 13, lineHeight: 19, marginTop: space.md }]}>
            By sending the code you agree to the{' '}
            <Text style={{ color: colors.blue, fontWeight: '600' }} onPress={() => router.push('/terms')} accessibilityRole="link">
              Community rules
            </Text>{' '}
            and{' '}
            <Text style={{ color: colors.blue, fontWeight: '600' }} onPress={() => router.push('/privacy')} accessibilityRole="link">
              Privacy policy
            </Text>
            . There’s no place on UniCircle for abuse, hate or sexual content, and anyone can be reported or blocked.
          </Text>
        </>
      ) : (
        <>
          <Text style={[type.subheading, { marginTop: space.lg }]}>Check your email</Text>
          <Text style={[type.caption, { marginTop: 6, lineHeight: 21 }]}>
            We sent a 6-digit code to <Text style={{ color: colors.text, fontWeight: '600' }}>{email.trim()}</Text>. It can take a minute, and it might be in junk.
          </Text>
          {moving ? (
            <Text style={[type.caption, { marginTop: space.sm, lineHeight: 21, color: colors.lavenderInk }]}>This email is from {emailUni}, so your profile will change to {emailUni}.</Text>
          ) : null}
          <TextInput
            ref={codeBox}
            value={code}
            onChangeText={(t) => {
              const digits = t.replace(/\D/g, '').slice(0, 6);
              setCode(digits);
              setError('');
              if (digits.length === 6) confirm(digits);
            }}
            placeholder="000000"
            placeholderTextColor={colors.textFaint}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={6}
            accessibilityLabel="6-digit code"
            style={[
              type.title,
              { marginTop: space.lg, height: 60, borderRadius: radius.md, borderWidth: 1, borderColor: error ? colors.danger : colors.border, backgroundColor: colors.surfaceAlt, textAlign: 'center', letterSpacing: 10, color: colors.text },
              { outlineStyle: 'none' } as object,
            ]}
          />
          {error ? <ErrorText text={error} /> : null}
          <Button label={busy ? 'Checking…' : 'Confirm'} icon="checkmark" onPress={() => confirm()} disabled={busy || code.length !== 6} style={{ marginTop: space.md }} />
          <Row gap={space.xl} style={{ marginTop: space.lg, justifyContent: 'center', flexWrap: 'wrap', rowGap: space.sm }}>
            <Pressable
              onPress={() => {
                setStep('email');
                setError('');
              }}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Change email</Text>
            </Pressable>
            <Pressable onPress={send} hitSlop={8} accessibilityRole="button" disabled={busy}>
              <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Send a new code</Text>
            </Pressable>
          </Row>
        </>
      )}
    </View>
  );
}

function ErrorText({ text }: { text: string }) {
  return (
    <Row gap={6} style={{ marginTop: space.sm, alignItems: 'flex-start' }}>
      <Ionicons name="alert-circle" size={15} color={colors.danger} style={{ marginTop: 2 }} />
      <Text style={[type.caption, { flex: 1, color: colors.danger, lineHeight: 20 }]} accessibilityRole="alert">
        {text}
      </Text>
    </Row>
  );
}
