import type { ReactNode } from 'react';
import { Pressable, type PressableProps, StyleSheet, View, type ViewStyle } from 'react-native';
import { noteHit } from '../state/live';
import { Icon } from './icon';
import type { IconName } from './icons';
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

export type ButtonKind = 'primary' | 'secondary' | 'onDark' | 'warning' | 'stop';

const LOOK: Record<ButtonKind, { box: ViewStyle; pressed: ViewStyle; ink: string }> = {
  primary: {
    box: { backgroundColor: colour.main, borderColor: colour.main },
    pressed: { backgroundColor: colour.mainPressed },
    ink: colour.onMain,
  },
  secondary: {
    box: { backgroundColor: colour.page, borderColor: colour.text },
    pressed: { backgroundColor: colour.bar },
    ink: colour.text,
  },
  /** The main button when it sits on a dark background. */
  onDark: {
    box: { backgroundColor: colour.page, borderColor: colour.page },
    pressed: { backgroundColor: colour.rule },
    ink: colour.text,
  },
  warning: {
    box: { backgroundColor: colour.page, borderColor: colour.red },
    pressed: { backgroundColor: colour.bar },
    ink: colour.red,
  },
  stop: {
    box: { backgroundColor: colour.red, borderColor: colour.red },
    pressed: { backgroundColor: colour.redPressed },
    ink: colour.onMain,
  },
};

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  hint?: string;
  icon?: IconName;
  disabled?: boolean;
  style?: ViewStyle;
}

export const Button = ({ label, onPress, kind = 'primary', hint, icon, disabled, style }: ButtonProps) => {
  const look = LOOK[kind];
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.button, look.box, pressed && look.pressed, disabled && styles.off, style]}
    >
      {icon ? <Icon name={icon} ink={disabled ? colour.soft : look.ink} /> : null}
      <Txt kind="strong" colour={disabled ? colour.soft : look.ink} centre style={styles.label}>
        {label}
      </Txt>
    </Press>
  );
};

interface LinkProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  style?: ViewStyle;
}

/** A quieter button, only as wide as its words. */
export const LinkButton = ({ label, onPress, icon, style }: LinkProps) => (
  <Press onPress={onPress} style={({ pressed }) => [styles.link, pressed && styles.linkPressed, style]}>
    {icon ? <Icon name={icon} size={22} /> : null}
    <Txt kind="strong" style={styles.label}>
      {label}
    </Txt>
  </Press>
);

export const Tick = ({ ink = colour.main }: { ink?: string }) => <Icon name="tick" size={26} ink={ink} />;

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
    style={({ pressed }) => [styles.choice, chosen && styles.chosen, pressed && styles.rowPressed, style]}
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
  /** A picture on a patch of its tab's colour. */
  icon?: IconName;
  tint?: { paper: string; ink: string };
}

/** One line in a list, with a thin rule above it. An arrow shows it can be pressed. */
export const Row = ({ title, about, note, onPress, icon, tint }: RowProps) => {
  const body = (
    <>
      {icon ? (
        <View style={[styles.patch, { backgroundColor: tint?.paper ?? colour.bar }]}>
          <Icon name={icon} size={28} ink={tint?.ink} />
        </View>
      ) : null}
      <View style={styles.choiceText}>
        <Txt kind="strong">
          {title}
        </Txt>
        {typeof about === 'string' ? <Txt kind="meta">{about}</Txt> : about}
      </View>
      {note ? <Txt kind="meta">{note}</Txt> : null}
      {onPress ? <Icon name="next" size={20} ink={colour.soft} /> : null}
    </>
  );
  return onPress ? (
    <Press onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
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
    paddingHorizontal: 14,
    borderRadius: RADIUS,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: { flexShrink: 1 },
  off: { backgroundColor: colour.bar, borderColor: colour.rule },
  link: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: RADIUS,
    backgroundColor: colour.bar,
  },
  linkPressed: { backgroundColor: colour.rule },
  rowPressed: { backgroundColor: colour.bar },
  patch: { width: 52, height: 52, borderRadius: RADIUS, alignItems: 'center', justifyContent: 'center' },
  choice: {
    minHeight: 62,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: RADIUS,
    borderWidth: 2,
    borderColor: colour.edge,
    margin: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chosen: { borderColor: colour.main, borderWidth: 3, margin: 0, backgroundColor: colour.chosen },
  choiceText: { flex: 1, gap: 2 },
  row: {
    minHeight: 72,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colour.rule,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
});
