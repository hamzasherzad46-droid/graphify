import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Input, Row, SheetHeader } from '@/components/ui';
import { B, goBack, L } from '@/components/doc';
import { sendContact } from '@/lib/social';
import { colors, space, type } from '@/lib/theme';

const ANSWERS: { q: string; a: React.ReactNode }[] = [
  { q: 'How do I report or block someone?', a: <>Open their profile, or tap ••• in your chat with them, then Report or Block. Reports are private.</> },
  { q: 'How do I delete my account?', a: <>Profile, then <B>Delete account</B>. Everything on our server goes straight away.</> },
  { q: 'My code email hasn’t come', a: <>It can take a minute. Check junk, and make sure you typed your university email. You can ask for a new code after a minute.</> },
];

/** Help and a way to reach the people who run UniCircle. Also at /support on the web (the App Store support link). */
export default function Support() {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const send = async () => {
    if (busy || message.trim().length < 5) return;
    setBusy(true);
    setError('');
    try {
      await sendContact(message.trim(), email.trim());
      setSent(true);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Couldn’t send that. Try again in a minute.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Contact us" onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 48, maxWidth: 680, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        {sent ? (
          <Card style={{ marginTop: space.lg, padding: space.xl, alignItems: 'center' }}>
            <Ionicons name="checkmark-circle" size={40} color={colors.success} />
            <Text style={[type.subheading, { marginTop: space.md }]}>Thanks, we’ve got it</Text>
            <Text style={[type.caption, { marginTop: 6, textAlign: 'center', lineHeight: 21 }]}>
              {email.trim() ? `We’ll reply to ${email.trim()}.` : 'You didn’t leave an email, so we can’t reply, but we’ll read it.'}
            </Text>
            <Button label="Done" variant="secondary" style={{ marginTop: space.lg, alignSelf: 'stretch' }} onPress={goBack} />
          </Card>
        ) : (
          <>
            <Text style={[type.body, { color: colors.textMuted, marginTop: space.md, lineHeight: 24, marginBottom: space.lg }]}>
              A question, a problem, or something we should know about? Write to the UniCircle team here. To report a person, use Report on their profile so we can see who it is.
            </Text>
            <Input
              label="Message"
              value={message}
              onChangeText={(t) => {
                setMessage(t);
                setError('');
              }}
              multiline
              maxLength={4000}
              placeholder="How can we help?"
              accessibilityLabel="Your message"
            />
            <Input
              label="Your email (to get a reply)"
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                setError('');
              }}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
            />
            {error ? (
              <Row gap={6} style={{ marginTop: -space.md, marginBottom: space.md, alignItems: 'flex-start' }}>
                <Ionicons name="alert-circle" size={15} color={colors.danger} style={{ marginTop: 2 }} />
                <Text style={[type.caption, { flex: 1, color: colors.danger }]} accessibilityRole="alert">
                  {error}
                </Text>
              </Row>
            ) : null}
            <Button label={busy ? 'Sending…' : 'Send'} icon="paper-plane-outline" disabled={busy || message.trim().length < 5} onPress={send} />
          </>
        )}

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.md }]}>Quick answers</Text>
        <View style={{ gap: space.md }}>
          {ANSWERS.map((x) => (
            <Card key={x.q} style={{ padding: space.lg }}>
              <Text style={type.bodyStrong}>{x.q}</Text>
              <Text style={[type.caption, { marginTop: 4, lineHeight: 21 }]}>{x.a}</Text>
            </Card>
          ))}
        </View>
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.xl }]}>
          <L to="/privacy">Privacy policy</L> · <L to="/terms">Community rules</L>
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
