import { Linking, Platform, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Header, Screen, Section, Text } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { radii, spacing, useColors } from '../../ui/theme';

const HELP = [
  { title: 'Emergency services (UK)', number: '999', detail: 'If you or someone else is in immediate danger.' },
  { title: 'Police non-emergency (UK)', number: '101', detail: 'To report a crime that is not an emergency.' },
  { title: 'Samaritans', number: '116 123', detail: 'Free, any time, if you need to talk to someone.' },
];

export default function Safety() {
  const c = useColors();
  return (
    <Screen>
      <Header title="Safety and help" onBack={() => goBack()} />

      <Section title="Urgent help">
        {HELP.map((h) => (
          <View key={h.number} style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, marginBottom: spacing.sm, gap: 4 }}>
            <Text variant="title">
              {h.title}: {h.number}
            </Text>
            <Text variant="secondary" muted>
              {h.detail}
            </Text>
            {Platform.OS !== 'web' ? (
              <Button
                label={`Call ${h.number}`}
                kind="secondary"
                onPress={() => void Linking.openURL(`tel:${h.number.replace(/\s/g, '')}`)}
                style={{ marginTop: spacing.xs }}
              />
            ) : null}
          </View>
        ))}
        <Text variant="caption" muted>
          These numbers are for the United Kingdom. If you are elsewhere, use your local emergency number.
        </Text>
      </Section>

      <Section title="Reporting">
        <Text style={{ marginBottom: spacing.sm }}>
          You can report anyone from their profile or from the conversation menu. Reports are confidential: the person is not
          told who reported them.
        </Text>
        <Text style={{ marginBottom: spacing.sm }}>
          When you report someone, we copy their profile and your recent conversation into the report, so the evidence is kept
          even if they unmatch you or delete their account. Reports about possible under-18s, child exploitation, threats and
          self-harm go to the front of the queue.
        </Text>
        <Text>Blocking is instant and silent. Safety features are always free.</Text>
      </Section>

      <Section title="Trusted contact">
        <Text style={{ marginBottom: spacing.sm }}>
          Add someone you trust. On a blind date or a Right Now meet, you can send them who you’re meeting, where and when, with a check-in
          timer and a “Check on me” button.
        </Text>
        <Button label="Trusted contact" kind="secondary" icon="shield" onPress={() => router.push('/settings/safety-contact')} />
      </Section>

      <Section title="Meeting someone">
        <Text style={{ marginBottom: spacing.sm }}>• Meet in a busy public place, and tell a friend where you’re going.</Text>
        <Text style={{ marginBottom: spacing.sm }}>• Arrange your own travel, and keep your phone charged.</Text>
        <Text style={{ marginBottom: spacing.sm }}>• Never send money or financial details to someone you’ve met online.</Text>
        <Text>• Be careful with links, and don’t share your home address or workplace until you trust someone.</Text>
      </Section>
    </Screen>
  );
}
