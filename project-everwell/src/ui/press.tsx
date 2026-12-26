import type { ReactNode } from 'react';
import { Pressable, type PressableProps, StyleSheet, View, type ViewStyle } from 'react-native';
import { noteHit } from '../state/live';
import { Txt } from './text';
import { colour, RADIUS, TOUCH } from './theme';

/** Every touch target in the app, so missed taps can be told apart from real ones. */
export const Press = ({ onPressIn, ...rest }: PressableProps) => (
  <Pressable
    accessibilityRole="button"
    {...rest}
    onPressIn={(event) => {
      noteHit();
      onPressIn?.(event);
    }}
  />
);

export type ButtonKind = 'primary' | 'secondary' | 'warning' | 'stop';

const LOOK: Record<ButtonKind, { box: ViewStyle; pressed: ViewStyle; ink: string }> = {
  primary: {
    box: { backgroundColor: colour.green, borderColor: colour.green },
    pressed: { backgroundColor: colour.greenPressed },
    ink: colour.onGreen,
  },
  secondary: {
    box: { backgroundColor: colour.page, borderColor: colour.green },
    pressed: { backgroundColor: colour.chosen },
    ink: colour.green,
  },
  warning: {
    box: { backgroundColor: colour.page, borderColor: colour.red },
    pressed: { backgroundColor: colour.bar },
    ink: colour.red,
  },
  stop: {
    box: { backgroundColor: colour.red, borderColor: colour.red },
    pressed: { backgroundColor: colour.redPressed },
    ink: colour.onGreen,
  },
};

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  hint?: string;
  disabled?: boolean;
  style?: ViewStyle;
}

export const Button = ({ label, onPress, kind = 'primary', hint, disabled, style }: ButtonProps) => {
  const look = LOOK[kind];
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.button, look.box, pressed && look.pressed, disabled && styles.off, style]}
    >
      <Txt kind="strong" colour={disabled ? colour.soft : look.ink} centre>
        {label}
      </Txt>
    </Press>
  );
};

export const LinkButton = ({ label, onPress, style }: { label: string; onPress: () => void; style?: ViewStyle }) => (
  <Press onPress={onPress} style={({ pressed }) => [styles.link, pressed && styles.linkPressed, style]}>
    <Txt kind="strong" colour={colour.green} style={styles.underline}>
      {label}
    </Txt>
  </Press>
);

export const Tick = ({ ink = colour.green }: { ink?: string }) => (
  <View style={[styles.tick, { borderColor: ink }]} aria-hidden />
);

interface ChoiceProps {
  label: string;
  hint?: string;
  chosen: boolean;
  onPress: () => void;
  /** Several can be chosen at once. */
  many?: boolean;
  style?: ViewStyle;
}

/** Chosen shows as a tick, a thicker edge and a fill, never by colour alone. */
export const Choice = ({ label, hint, chosen, onPress, many, style }: ChoiceProps) => (
  <Press
    onPress={onPress}
    accessibilityRole={many ? 'checkbox' : 'radio'}
    accessibilityState={{ checked: chosen }}
    aria-checked={chosen}
    style={({ pressed }) => [styles.choice, chosen && styles.chosen, pressed && styles.linkPressed, style]}
  >
    <View style={styles.choiceText}>
      <Txt kind="strong">{label}</Txt>
      {hint ? <Txt kind="meta">{hint}</Txt> : null}
    </View>
    {chosen ? <Tick /> : null}
  </Press>
);

interface RowProps {
  title: string;
  about?: ReactNode;
  /** On the right, such as "8 min" or "Done". */
  note?: string;
  onPress?: () => void;
  serif?: boolean;
}

/** One line in a list, with a thin rule above it. */
export const Row = ({ title, about, note, onPress, serif }: RowProps) => {
  const body = (
    <>
      <View style={styles.choiceText}>
        <Txt kind={serif ? 'h3' : 'strong'} colour={onPress ? colour.green : undefined}>
          {title}
        </Txt>
        {typeof about === 'string' ? <Txt>{about}</Txt> : about}
      </View>
      {note ? <Txt kind="meta">{note}</Txt> : null}
    </>
  );
  return onPress ? (
    <Press onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.linkPressed]}>
      {body}
    </Press>
  ) : (
    <View style={styles.row}>{body}</View>
  );
};

const styles = StyleSheet.create({
  button: {
    minHeight: 60,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: RADIUS,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  off: { backgroundColor: colour.bar, borderColor: colour.rule },
  link: { minHeight: TOUCH, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: 12 },
  linkPressed: { backgroundColor: colour.chosen },
  underline: { textDecorationLine: 'underline' },
  tick: {
    width: 10,
    height: 19,
    borderRightWidth: 3,
    borderBottomWidth: 3,
    transform: [{ rotate: '42deg' }],
    marginTop: -5,
    marginHorizontal: 6,
  },
  choice: {
    minHeight: 62,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: RADIUS,
    borderWidth: 1.5,
    borderColor: colour.edge,
    margin: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chosen: { borderColor: colour.green, borderWidth: 2.5, margin: 0, backgroundColor: colour.chosen },
  choiceText: { flex: 1, gap: 2 },
  row: {
    minHeight: 64,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colour.rule,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
});
