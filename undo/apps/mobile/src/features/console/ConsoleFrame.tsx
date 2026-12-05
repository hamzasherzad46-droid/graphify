import type { ReactNode } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chip, Header, Screen, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { goBack } from '../navigation';
import { radii, spacing, useColors } from '../../ui/theme';

export interface NavItem<T extends string> {
  value: T;
  label: string;
  /** How many items are waiting, shown next to the label. */
  badge?: number;
}

/**
 * The console's frame: a sidebar on a computer-sized screen, a scrolling row of sections on a
 * phone.
 */
export function ConsoleFrame<T extends string>({
  items,
  value,
  onChange,
  children,
}: {
  items: Array<NavItem<T>>;
  value: T;
  onChange: (v: T) => void;
  children: ReactNode;
}) {
  const c = useColors();
  const { width } = useWindowDimensions();

  if (width >= 900) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.background }}>
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <View style={{ width: 240, borderRightWidth: 1, borderRightColor: c.border, padding: spacing.lg, gap: 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to the app"
              onPress={() => goBack()}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.md }}
            >
              <Icon name="back" size={18} color={c.textSecondary} />
              <Text variant="secondary" muted>
                Back to the app
              </Text>
            </Pressable>
            <Text variant="displayS" style={{ marginBottom: spacing.md }}>
              Moderation
            </Text>
            {items.map((item) => {
              const selected = item.value === value;
              return (
                <Pressable
                  key={item.value}
                  accessibilityRole="tab"
                  aria-selected={selected}
                  testID={`nav-${item.value}`}
                  onPress={() => onChange(item.value)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingHorizontal: spacing.md,
                    paddingVertical: 10,
                    borderRadius: radii.input,
                    backgroundColor: selected ? c.primary : pressed ? c.surface : 'transparent',
                  })}
                >
                  <Text color={selected ? c.onPrimary : c.text}>{item.label}</Text>
                  {item.badge ? (
                    <Text variant="caption" color={selected ? c.onPrimary : c.textSecondary}>
                      {item.badge}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.xl, paddingTop: spacing.xl + spacing.md }}>
            <View style={{ width: '100%', maxWidth: 880 }}>{children}</View>
          </ScrollView>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Screen>
      <Header title="Moderation" onBack={() => goBack()} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.xs, paddingBottom: spacing.lg }}
        style={{ marginHorizontal: -spacing.xl, paddingHorizontal: spacing.xl, flexGrow: 0 }}
      >
        {items.map((item) => (
          <Chip
            key={item.value}
            label={item.badge ? `${item.label} · ${item.badge}` : item.label}
            selected={item.value === value}
            onPress={() => onChange(item.value)}
            testID={`nav-${item.value}`}
          />
        ))}
        <View style={{ width: spacing.xl }} />
      </ScrollView>
      {children}
    </Screen>
  );
}
