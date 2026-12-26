import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { closeDialog, useLive } from '../state/live';
import { Button } from './press';
import { Txt } from './text';
import { colour, MARGIN, RADIUS, WIDTH } from './theme';

/** Covers the screen but not the top bar, so Listen and Ask stay where they are. */
export const DialogHost = () => {
  const dialog = useLive((live) => live.dialog);
  const insets = useSafeAreaInsets();
  if (!dialog) return null;
  return (
    <View
      style={[styles.shade, { paddingBottom: Math.max(insets.bottom, MARGIN - 8) }]}
      accessibilityViewIsModal
      role="dialog"
      aria-modal
      aria-label={dialog.title}
    >
      <View style={styles.panel}>
        <Txt kind="h2" accessibilityLiveRegion="assertive">
          {dialog.title}
        </Txt>
        {dialog.big ? (
          <Txt kind="h1" selectable style={styles.big}>
            {dialog.big}
          </Txt>
        ) : null}
        {dialog.text ? <Txt>{dialog.text}</Txt> : null}
        {dialog.actions.map((action) => (
          <Button
            key={action.label}
            label={action.label}
            kind={action.kind}
            onPress={() => {
              closeDialog();
              action.onPress?.();
            }}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  shade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colour.shade,
    justifyContent: 'flex-end',
    padding: MARGIN - 8,
  },
  panel: {
    backgroundColor: colour.card,
    borderRadius: RADIUS + 6,
    padding: 24,
    gap: 14,
    width: '100%',
    maxWidth: WIDTH - 24,
    alignSelf: 'center',
  },
  big: { letterSpacing: 0.5 },
});
