import { View } from 'react-native';
import { COMPANION_TONES, COMPANION_TONE_DESCRIPTIONS, COMPANION_TONE_LABELS, type CompanionTone } from '@undo/shared';
import { Chip, ChipRow, Field, Segmented, Text, ToggleRow } from '../../ui/components';
import { spacing } from '../../ui/theme';

export interface CompanionChoices {
  nickname: string;
  tone: CompanionTone;
  humour: number;
  memoryEnabled: boolean;
}

export const DEFAULT_CHOICES: CompanionChoices = { nickname: 'Sunny', tone: 'balanced', humour: 3, memoryEnabled: false };

const HUMOUR_LABELS = ['Serious', 'A touch', 'Some', 'Plenty', 'Lots', 'Non-stop'];

/** Name, personality and memory: used when setting up and in settings. */
export function CompanionForm({
  value,
  onChange,
  errors,
}: {
  value: CompanionChoices;
  onChange: (next: CompanionChoices) => void;
  errors: Record<string, string>;
}) {
  return (
    <View>
      <Field
        label="Its name"
        value={value.nickname}
        onChangeText={(nickname) => onChange({ ...value, nickname })}
        maxLength={30}
        autoCapitalize="words"
        error={errors.nickname}
        testID="companion-nickname"
      />

      <Text variant="caption" muted style={{ marginBottom: spacing.xs }}>
        Personality
      </Text>
      <ChipRow>
        {COMPANION_TONES.map((tone) => (
          <Chip
            key={tone}
            label={COMPANION_TONE_LABELS[tone]}
            selected={value.tone === tone}
            onPress={() => onChange({ ...value, tone })}
            testID={`companion-tone-${tone}`}
          />
        ))}
      </ChipRow>
      <Text variant="secondary" muted style={{ marginTop: spacing.xs, marginBottom: spacing.lg }}>
        {COMPANION_TONE_DESCRIPTIONS[value.tone]}
      </Text>

      <Text variant="caption" muted style={{ marginBottom: spacing.xs }}>
        Humour: {HUMOUR_LABELS[value.humour]}
      </Text>
      <Segmented
        options={HUMOUR_LABELS.map((_, i) => ({ value: String(i), label: String(i) }))}
        value={String(value.humour)}
        onChange={(v) => onChange({ ...value, humour: Number(v) })}
      />
      <Text variant="caption" muted style={{ marginTop: spacing.xxs, marginBottom: spacing.lg }}>
        0 is serious, 5 is as funny as it gets. It never jokes about something serious.
      </Text>

      <ToggleRow
        label="Remember things about me"
        description="It notes things you mention, like your interests and plans, so chats feel more personal. You can see, change and delete everything it remembers. It’s told never to note health, money or contact details."
        value={value.memoryEnabled}
        onChange={(memoryEnabled) => onChange({ ...value, memoryEnabled })}
      />
    </View>
  );
}
