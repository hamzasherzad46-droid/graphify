import { forwardRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text as RNText,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fonts, radii, spacing, typeScale, useColors } from './theme';
import { Icon, type IconName } from './icons';

type TextVariant = 'displayL' | 'displayM' | 'displayS' | 'title' | 'body' | 'secondary' | 'caption' | 'overline';

const VARIANTS: Record<TextVariant, TextStyle> = {
  displayL: { fontFamily: fonts.display, fontSize: typeScale.displayL, lineHeight: 40, letterSpacing: -0.5 },
  displayM: { fontFamily: fonts.display, fontSize: typeScale.displayM, lineHeight: 34, letterSpacing: -0.3 },
  displayS: { fontFamily: fonts.displayBold, fontSize: typeScale.displayS, lineHeight: 28 },
  title: { fontFamily: fonts.textSemibold, fontSize: typeScale.body, lineHeight: 24 },
  body: { fontFamily: fonts.text, fontSize: typeScale.body, lineHeight: 24 },
  secondary: { fontFamily: fonts.text, fontSize: typeScale.secondary, lineHeight: 21 },
  caption: { fontFamily: fonts.textMedium, fontSize: typeScale.caption, lineHeight: 18 },
  overline: { fontFamily: fonts.textBold, fontSize: typeScale.overline, lineHeight: 14, letterSpacing: 1.2, textTransform: 'uppercase' },
};

export function Text({
  variant = 'body',
  color,
  muted,
  style,
  children,
  ...rest
}: {
  variant?: TextVariant;
  color?: string;
  muted?: boolean;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  accessibilityRole?: 'header' | 'text' | 'link' | 'alert';
  selectable?: boolean;
  testID?: string;
}) {
  const c = useColors();
  return (
    <RNText style={[VARIANTS[variant], { color: color ?? (muted ? c.textSecondary : c.text) }, style]} {...rest}>
      {children}
    </RNText>
  );
}

export function Screen({
  children,
  scroll = true,
  padded = true,
  edges = ['top', 'bottom'],
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: Array<'top' | 'bottom' | 'left' | 'right'>;
  footer?: ReactNode;
}) {
  const c = useColors();
  const inner: ViewStyle = padded ? { paddingHorizontal: spacing.xl, paddingVertical: spacing.lg } : {};
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          {scroll ? (
            <ScrollView contentContainerStyle={[inner, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          ) : (
            <View style={[inner, { flex: 1 }]}>{children}</View>
          )}
          {footer ? <View style={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.md }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent' | 'destructive';

export function Button({
  label,
  onPress,
  kind = 'primary',
  loading,
  disabled,
  icon,
  style,
  accessibilityHint,
  testID,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
}) {
  const c = useColors();
  const bg: Record<ButtonKind, string> = {
    primary: c.primary,
    accent: c.accent,
    secondary: c.surface,
    ghost: 'transparent',
    danger: 'transparent',
    destructive: c.danger,
  };
  const fg: Record<ButtonKind, string> = {
    primary: c.onPrimary,
    accent: c.onAccent,
    secondary: c.text,
    ghost: c.primaryText,
    danger: c.danger,
    // White on the light-theme red; ink on the lighter dark-theme red (both pass WCAG AA).
    destructive: c.scheme === 'dark' ? '#121216' : '#FFFFFF',
  };
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      disabled={!!inactive}
      aria-busy={!!loading}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        {
          minHeight: 52,
          borderRadius: radii.pill,
          paddingHorizontal: spacing.xl,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: spacing.xs,
          backgroundColor: bg[kind],
          borderWidth: kind === 'secondary' ? 1 : 0,
          borderColor: c.border,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed && !inactive ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg[kind]} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={fg[kind]} /> : null}
          <RNText style={{ fontFamily: fonts.textSemibold, fontSize: 16, color: fg[kind] }}>{label}</RNText>
        </>
      )}
    </Pressable>
  );
}

export const Field = forwardRef<
  TextInputInstance,
  TextInputProps & { label: string; error?: string; hint?: string; testID?: string }
>(function Field({ label, error, hint, style, ...input }, ref) {
  const c = useColors();
  return (
    <View style={{ gap: spacing.xxs, marginBottom: spacing.md }}>
      <Text variant="caption" muted>
        {label}
      </Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={c.textSecondary}
        style={[
          {
            minHeight: 52,
            borderRadius: radii.input,
            borderWidth: 1,
            borderColor: error ? c.danger : c.border,
            backgroundColor: c.surface,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            color: c.text,
            fontFamily: fonts.text,
            fontSize: typeScale.body,
          },
          style,
        ]}
        {...input}
      />
      {error ? (
        <Text variant="caption" color={c.danger} accessibilityRole="alert">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" muted>
          {hint}
        </Text>
      ) : null}
    </View>
  );
});

export function Chip({
  label,
  selected,
  onPress,
  tone = 'default',
  testID,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: 'default' | 'highlight';
  testID?: string;
}) {
  const c = useColors();
  const bg = tone === 'highlight' ? c.highlight : selected ? c.primary : c.surface;
  const fg = tone === 'highlight' ? c.onHighlight : selected ? c.onPrimary : c.text;
  const content = (
    <RNText style={{ fontFamily: fonts.textMedium, fontSize: 14, color: fg }}>{label}</RNText>
  );
  const style: ViewStyle = {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: bg,
    borderWidth: tone === 'highlight' || selected ? 0 : 1,
    borderColor: c.border,
  };
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={!!selected}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [style, { opacity: pressed ? 0.8 : 1 }]}
      testID={testID}
    >
      {content}
    </Pressable>
  );
}

/** A tickable row: a box, a label, and an optional line of detail. */
export function Checkbox({
  label,
  detail,
  checked,
  onChange,
  disabled,
  testID,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  testID?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={checked}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: spacing.sm,
        alignItems: detail ? 'flex-start' : 'center',
        paddingVertical: spacing.sm,
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
      })}
      testID={testID}
    >
      <View
        style={{
          width: 24,
          height: 24,
          marginTop: detail ? 2 : 0,
          borderRadius: 6,
          borderWidth: 2,
          borderColor: checked ? c.primary : c.textSecondary,
          backgroundColor: checked ? c.primary : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Icon name="check" size={16} color={c.onPrimary} strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text>{label}</Text>
        {detail ? (
          <Text variant="secondary" muted>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>{children}</View>;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
  label,
  testID,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
  /** What the choice is about, read out with the options. */
  label?: string;
  /** Each option gets `${testID}-${value}`. */
  testID?: string;
}) {
  const c = useColors();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        backgroundColor: c.surface,
        borderRadius: radii.pill,
        padding: 4,
        borderWidth: 1,
        borderColor: c.border,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            aria-selected={active}
            accessibilityLabel={o.label}
            accessibilityState={{ selected: active, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            testID={testID ? `${testID}-${o.value}` : undefined}
            style={{
              flex: 1,
              minHeight: 40,
              borderRadius: radii.pill,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: active ? c.text : 'transparent',
            }}
          >
            <RNText style={{ fontFamily: fonts.textSemibold, fontSize: 14, color: active ? c.background : c.textSecondary }}>
              {o.label}
            </RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

// react-native-web colours the "on" thumb from its own prop, not thumbColor.
const WEB_SWITCH_PROPS: object = Platform.OS === 'web' ? { activeThumbColor: '#FFFFFF' } : {};

export function ToggleRow({
  label,
  description,
  value,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="title">{label}</Text>
        {description ? (
          <Text variant="secondary" muted>
            {description}
          </Text>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: c.primary, false: c.border }}
        thumbColor="#FFFFFF"
        {...WEB_SWITCH_PROPS}
      />
    </View>
  );
}

export function ListRow({
  label,
  detail,
  onPress,
  icon,
  danger,
}: {
  label: string;
  detail?: string;
  onPress: () => void;
  icon?: IconName;
  danger?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={22} color={danger ? c.danger : c.text} /> : null}
      <View style={{ flex: 1 }}>
        <Text variant="title" color={danger ? c.danger : undefined}>
          {label}
        </Text>
        {detail ? (
          <Text variant="secondary" muted>
            {detail}
          </Text>
        ) : null}
      </View>
      <View style={{ transform: [{ rotate: '180deg' }] }}>
        <Icon name="back" size={18} color={c.textSecondary} />
      </View>
    </Pressable>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warning' | 'danger' | 'success'; children: ReactNode }) {
  const c = useColors();
  const color = tone === 'warning' ? c.warning : tone === 'danger' ? c.danger : tone === 'success' ? c.success : c.primaryText;
  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      style={{
        borderLeftWidth: 3,
        borderLeftColor: color,
        backgroundColor: c.surface,
        borderRadius: radii.card,
        padding: spacing.md,
        marginBottom: spacing.md,
      }}
    >
      <Text variant="secondary">{children}</Text>
    </View>
  );
}

export function Header({ title, onBack, right }: { title?: string; onBack?: () => void; right?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: spacing.sm, marginBottom: spacing.sm }}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          hitSlop={12}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginLeft: -8 }}
        >
          <Icon name="back" color={c.text} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>{title ? <Text variant="displayS" accessibilityRole="header">{title}</Text> : null}</View>
      {right}
    </View>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  size = 44,
  tone = 'surface',
  disabled = false,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  tone?: 'surface' | 'primary' | 'plain';
  disabled?: boolean;
  testID?: string;
}) {
  const c = useColors();
  const bg = tone === 'primary' ? c.primary : tone === 'surface' ? c.surface : 'transparent';
  const fg = tone === 'primary' ? c.onPrimary : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
        borderWidth: tone === 'surface' ? 1 : 0,
        borderColor: c.border,
        opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
      })}
    >
      <Icon name={icon} size={Math.round(size * 0.48)} color={fg} />
    </Pressable>
  );
}

export function Loading() {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}>
      <ActivityIndicator color={c.primaryText} />
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: spacing.xl }}>
      <Text variant="overline" muted style={{ marginBottom: spacing.xs }}>
        {title}
      </Text>
      {children}
    </View>
  );
}
