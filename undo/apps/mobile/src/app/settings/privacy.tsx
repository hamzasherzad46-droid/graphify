import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { VOICE_SETTINGS, VOICE_SETTING_LABELS, type MeDto, type PrivacyDto, type SensitiveDto, type VoiceSetting } from '@undo/shared';
import { errorMessage, get, patch, put } from '../../lib/api';
import { useMe, useSession } from '../../lib/session';
import { Header, ListRow, Notice, Screen, Section, Segmented, Text, ToggleRow } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { spacing } from '../../ui/theme';

export default function Privacy() {
  const me = useMe();
  const { setMe } = useSession();
  // Shown when the feature is on, or when someone shared details earlier (so they can always delete them).
  const sensitive = useQuery({ queryKey: ['sensitive'], queryFn: () => get<SensitiveDto>('/v1/me/sensitive') });
  const s = sensitive.data;
  const showSensitive = !!s && (s.available || s.consent !== null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function update(change: Partial<PrivacyDto>) {
    setBusy(true);
    setError(null);
    try {
      setMe(await patch<MeDto>('/v1/me/privacy', change));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function setVisible(visible: boolean) {
    setBusy(true);
    setError(null);
    try {
      setMe(await put<MeDto>('/v1/me/visibility', { visible }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Privacy" onBack={() => goBack()} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Text muted style={{ marginBottom: spacing.lg }}>
        Distance, activity, read receipts and typing work both ways: if you turn one off, you stop seeing it for other people too.
      </Text>
      <Section title="Discovery">
        <ToggleRow
          label="Show me in discovery"
          description="When this is off, nobody new sees you. Your matches and conversations stay."
          value={me.profile?.visible ?? false}
          onChange={setVisible}
          disabled={busy}
        />
        <ToggleRow
          label="Show my distance"
          description="Distances are rounded to whole kilometres and never shown more precisely than about 1 km."
          value={me.privacy.showDistance}
          onChange={(v) => update({ showDistance: v })}
          disabled={busy}
        />
        <ToggleRow
          label="Show when I’m active"
          description="Shows “Active today” on your profile. Never an exact time."
          value={me.privacy.showActiveStatus}
          onChange={(v) => update({ showActiveStatus: v })}
          disabled={busy}
        />
        <ToggleRow
          label="Show me as a mutual connection"
          description="Your connections can see that you know someone they might meet, and meet people through you. When this is off, you’re never named and nobody is introduced through you."
          value={me.privacy.showAsMutual}
          onChange={(v) => update({ showAsMutual: v })}
          disabled={busy}
        />
        <ToggleRow
          label="Friends can introduce me"
          description="Your connections can introduce you to someone they know. You always choose yes or no, privately."
          value={me.privacy.allowIntros}
          onChange={(v) => update({ allowIntros: v })}
          disabled={busy}
        />
      </Section>
      <Section title="Messages">
        <ToggleRow
          label="Read receipts"
          description="Lets people see when you have read their messages."
          value={me.privacy.readReceipts}
          onChange={(v) => update({ readReceipts: v })}
          disabled={busy}
        />
        <ToggleRow
          label="Typing indicator"
          description="Lets people see when you are typing."
          value={me.privacy.typingIndicators}
          onChange={(v) => update({ typingIndicators: v })}
          disabled={busy}
        />
        <View style={{ gap: spacing.sm, paddingVertical: spacing.sm }}>
          <Text variant="title">Voice messages</Text>
          <Segmented
            label="Voice messages"
            options={VOICE_SETTINGS.map((v) => ({ value: v, label: VOICE_SETTING_LABELS[v] }))}
            value={me.privacy.voiceMessages}
            onChange={(v) => {
              if (v !== me.privacy.voiceMessages) void update({ voiceMessages: v });
            }}
            disabled={busy}
            testID="voice-setting"
          />
          <Text variant="secondary" muted testID="voice-setting-detail">
            {VOICE_DETAILS[me.privacy.voiceMessages]}
          </Text>
        </View>
      </Section>
      {showSensitive ? (
        <Section title="Sensitive details">
          <ListRow
            icon="people"
            label="Ethnicity and skin tone"
            detail={s.consent ? 'You agreed to share these. Change or delete them.' : 'Optional. Not shared.'}
            onPress={() => router.push('/settings/sensitive')}
          />
        </Section>
      ) : null}
    </Screen>
  );
}

const VOICE_DETAILS: Record<VoiceSetting, string> = {
  off: 'Nobody can send you voice messages.',
  on: 'Your matches can send you voice messages once you’ve written to them.',
  voice_first:
    'A new match can only say hi with a voice note of 5 to 60 seconds. Text, photos and plans unlock for them once you reply. Your profile shows that you use Voice First.',
};
