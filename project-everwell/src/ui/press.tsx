import type { ReactNode } from 'react';
import { Pressable, type PressableProps, StyleSheet, View, type ViewStyle } from 'react-native';
import { noteHit } from '../state/live';
import { Icon } from './icon';
import type { IconName } from './icons';
import { Txt } from './text';
import { colour, RADIUS_SMALL, TOUCH } from './theme';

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

const LOOK: Record<ButtonKind, { box: string; pressed: string; ink: string }> = {
  primary: { box: colour.main, pressed: colour.mainPressed, ink: colour.onMain },
  secondary: { box: colour.soft, pressed: colour.softPressed, ink: colour.text },
  /** The main button when it sits on black. */
  onDark: { box: colour.card, pressed: colour.soft, ink: colour.text },
  warning: { box: colour.redSoft, pressed: colour.softPressed, ink: colour.red },
  stop: { box: colour.red, pressed: colour.redPressed, ink: colour.onMain },
};

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  hint?: string;
  /** Said in place of the label when that needs more words. It always starts with the label. */
  said?: string;
  icon?: IconName;
  disabled?: boolean;
  style?: ViewStyle;
}

export const Button = ({ label, onPress, kind = 'primary', hint, said, icon, disabled, style }: ButtonProps) => {
  const look = LOOK[kind];
  const ink = disabled ? colour.quiet : look.ink;
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={said}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: disabled ? colour.soft : pressed ? look.pressed : look.box },
        style,
      ]}
    >
      {icon ? <Icon name={icon} ink={ink} /> : null}
      <Txt kind="strong" colour={ink} centre style={styles.label}>
        {label}
      </Txt>
    </Press>
  );
};

interface LinkProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  said?: string;
  style?: ViewStyle;
}

/** A quieter button, only as wide as its words. */
export const LinkButton = ({ label, onPress, icon, said, style }: LinkProps) => (
  <Press
    onPress={onPress}
    accessibilityLabel={said}
    style={({ pressed }) => [styles.link, pressed && styles.linkPressed, style]}
  >
    {icon ? <Icon name={icon} size={22} /> : null}
    <Txt kind="strong" style={styles.label}>
      {label}
    </Txt>
  </Press>
);

/** An empty circle, or a black one with a tick. Square corners mean several can be chosen. */
export const Tick = ({ on, square, size = 34 }: { on: boolean; square?: boolean; size?: number }) => (
  <View
    style={[
      styles.tick,
      { width: size, height: size, borderRadius: square ? size * 0.32 : size / 2 },
      on && styles.ticked,
    ]}
  >
    {on ? <Icon name="tick" size={size * 0.62} ink={colour.onMain} /> : null}
  </View>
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

/** Chosen shows as a tick and a thick edge, never by colour alone. */
export const Choice = ({ label, hint, chosen, onPress, many, style }: ChoiceProps) => (
  <Press
    onPress={onPress}
    accessibilityRole={many ? 'checkbox' : 'radio'}
    accessibilityState={{ checked: chosen }}
    aria-checked={chosen}
    style={({ pressed }) => [styles.choice, chosen && styles.chosen, pressed && styles.cardPressed, style]}
  >
    <View style={styles.words}>
      <Txt kind="strong">{label}</Txt>
      {hint ? <Txt kind="meta">{hint}</Txt> : null}
    </View>
    <Tick on={chosen} square={many} size={28} />
  </Press>
);

/** A short choice, for a group that sits side by side. The one that's chosen is filled in and ticked. */
export const Chip = ({ label, chosen, onPress, many, style }: ChoiceProps) => (
  <Press
    onPress={onPress}
    accessibilityRole={many ? 'checkbox' : 'radio'}
    accessibilityState={{ checked: chosen }}
    aria-checked={chosen}
    style={({ pressed }) => [styles.chip, chosen ? styles.chipOn : pressed && styles.cardPressed, style]}
  >
    {chosen ? <Icon name="tick" size={20} ink={colour.onMain} /> : null}
    <Txt kind="strong" centre colour={chosen ? colour.onMain : undefined} style={styles.label}>
      {label}
    </Txt>
  </Press>
);

interface RowProps {
  title: string;
  about?: ReactNode;
  /** On the right, such as "8 min" or "Done". */
  note?: string;
  onPress?: () => void;
  icon?: IconName;
}

/** A white card with one thing in it. An arrow shows it can be pressed. */
export const Row = ({ title, about, note, onPress, icon }: RowProps) => {
  const body = (
    <>
      {icon ? (
        <View style={styles.patch}>
          <Icon name={icon} size={26} />
        </View>
      ) : null}
      <View style={styles.words}>
        <Txt kind="strong">{title}</Txt>
        {typeof about === 'string' ? <Txt kind="meta">{about}</Txt> : about}
      </View>
      {note ? <Txt kind="meta">{note}</Txt> : null}
      {onPress ? <Icon name="next" size={18} ink={colour.quiet} /> : null}
    </>
  );
  return onPress ? (
    <Press onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.cardPressed]}>
      {body}
    </Press>
  ) : (
    <View style={styles.row}>{body}</View>
  );
};

/** Cards that belong together sit closer to each other. */
export const Rows = ({ children }: { children: ReactNode }) => <View style={styles.rows}>{children}</View>;

const styles = StyleSheet.create({
  button: {
    minHeight: 64,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 34,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: { flexShrink: 1 },
  link: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 30,
    backgroundColor: colour.soft,
  },
  linkPressed: { backgroundColor: colour.softPressed },
  tick: {
    borderWidth: 2.5,
    borderColor: colour.edge,
    backgroundColor: colour.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticked: { backgroundColor: colour.main, borderColor: colour.main },
  choice: {
    minHeight: 68,
    paddingVertical: 14,
    paddingLeft: 20,
    paddingRight: 16,
    borderRadius: RADIUS_SMALL,
    backgroundColor: colour.card,
    borderWidth: 2.5,
    borderColor: colour.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chosen: { borderColor: colour.main },
  chip: {
    minHeight: 64,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 32,
    backgroundColor: colour.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  chipOn: { backgroundColor: colour.main },
  cardPressed: { backgroundColor: colour.soft },
  words: { flex: 1, gap: 2 },
  patch: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colour.accent,
  },
  row: {
    minHeight: 76,
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: RADIUS_SMALL,
    backgroundColor: colour.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  rows: { gap: 10 },
});
