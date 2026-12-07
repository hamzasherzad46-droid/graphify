import { Linking, Pressable, View } from 'react-native';
import type { CrisisResourceDto } from '@undo/shared';
import { Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { radii, spacing, useColors } from '../../ui/theme';

function open(url: string) {
  void Linking.openURL(url).catch(() => undefined);
}

/** Support services for the person's country, with buttons that call, text or open each one. */
export function SupportServices({ resources, compact = false }: { resources: CrisisResourceDto[]; compact?: boolean }) {
  const c = useColors();
  return (
    <View style={{ gap: spacing.xs }} testID="support-services">
      {resources.map((r) => (
        <View
          key={r.name}
          style={{ backgroundColor: c.surface, borderRadius: radii.card, borderWidth: 1, borderColor: c.border, padding: compact ? spacing.sm : spacing.md, gap: 4 }}
        >
          <Text variant="title">{r.name}</Text>
          {!compact ? (
            <Text variant="secondary" muted>
              {r.detail}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 2 }}>
            {r.call ? <Action label={`Call ${r.call}`} icon="sound" onPress={() => open(`tel:${r.call}`)} /> : null}
            {r.text ? (
              <Action
                label={r.text.body ? `Text ${r.text.body} to ${r.text.to}` : `Text ${r.text.to}`}
                icon="chat"
                onPress={() => open(`sms:${r.text!.to}${r.text!.body ? `?&body=${encodeURIComponent(r.text!.body)}` : ''}`)}
              />
            ) : null}
            {r.url ? <Action label={r.url.replace(/^https:\/\//, '')} icon="share" onPress={() => open(r.url!)} /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function Action({ label, icon, onPress }: { label: string; icon: 'sound' | 'chat' | 'share'; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 40,
        paddingHorizontal: spacing.sm,
        borderRadius: radii.pill,
        backgroundColor: c.primary,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Icon name={icon} size={16} color={c.onPrimary} />
      <Text variant="caption" color={c.onPrimary}>
        {label}
      </Text>
    </Pressable>
  );
}
