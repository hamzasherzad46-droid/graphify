import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Text } from './components';
import { radii, spacing, useColors } from './theme';

/** Bottom sheet built on Modal so it works the same on iOS, Android and web. */
export function Sheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(18,18,22,0.5)' }} />
      <View
        accessibilityViewIsModal
        style={{
          backgroundColor: c.background,
          borderTopLeftRadius: radii.sheet,
          borderTopRightRadius: radii.sheet,
          paddingHorizontal: spacing.xl,
          paddingTop: spacing.md,
          paddingBottom: Math.max(insets.bottom, spacing.lg),
          maxHeight: '85%',
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
      >
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, marginBottom: spacing.md }} />
        {title ? (
          <Text variant="displayS" accessibilityRole="header" style={{ marginBottom: spacing.md }}>
            {title}
          </Text>
        ) : null}
        <ScrollView>{children}</ScrollView>
      </View>
    </Modal>
  );
}

export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onCancel} title={title}>
      <Text muted style={{ marginBottom: spacing.xl }}>
        {message}
      </Text>
      <View style={{ gap: spacing.sm }}>
        <Button label={confirmLabel} onPress={onConfirm} loading={busy} kind={danger ? 'destructive' : 'primary'} testID="confirm" />
        <Button label="Cancel" kind="secondary" onPress={onCancel} />
      </View>
    </Sheet>
  );
}
