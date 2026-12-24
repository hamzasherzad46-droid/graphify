import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  LayoutChangeEvent,
  Platform,
  Pressable,
  PressableProps,
  ScrollView,
  StyleProp,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { colors, radius, shadow, space, type } from "@/lib/theme";

export type IconName = React.ComponentProps<typeof Ionicons>["name"];

const useNative = Platform.OS !== "web";

export function tap() {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
}

const OUTER_KEYS = [
  "flex",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "width",
  "minWidth",
  "maxWidth",
  "alignSelf",
  "margin",
  "marginTop",
  "marginBottom",
  "marginLeft",
  "marginRight",
  "marginHorizontal",
  "marginVertical",
  "position",
  "top",
  "left",
  "right",
  "bottom",
] as const;

/** Pressable with a soft spring scale — the core tactile feel of the app. */
/**
 * Apple's smallest tap area is 44×44 points. Anything drawn smaller reaches it invisibly: by its
 * known width and height, or a little all round when the size comes from its content.
 */
const MIN_TAP = 44;
function tapSlop(flat: ViewStyle) {
  const side = (v: unknown) => (typeof v === 'number' ? Math.max(0, Math.ceil((MIN_TAP - v) / 2)) : 4);
  const v = side(flat.height ?? flat.minHeight);
  const h = side(flat.width ?? flat.minWidth);
  return { top: v, bottom: v, left: h, right: h };
}

export function PressableScale({
  style,
  children,
  onPress,
  scaleTo = 0.97,
  haptic = true,
  ...rest
}: PressableProps & {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: boolean;
  children?: React.ReactNode;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) =>
    Animated.spring(scale, {
      toValue: v,
      useNativeDriver: useNative,
      speed: 40,
      bounciness: 6,
    }).start();
  // Layout props must live on the outer Pressable so flex rows and fixed widths behave.
  const flat = (StyleSheet.flatten(style) || {}) as ViewStyle;
  const outer: ViewStyle = {};
  const inner: Record<string, unknown> = { ...flat };
  for (const k of OUTER_KEYS) {
    if (k in flat) {
      (outer as Record<string, unknown>)[k] = (flat as Record<string, unknown>)[
        k
      ];
      delete inner[k];
    }
  }
  if (
    outer.flex !== undefined ||
    outer.flexGrow !== undefined ||
    outer.alignSelf === "stretch"
  )
    inner.flexGrow = 1;
  return (
    <Pressable
      hitSlop={tapSlop(flat)}
      {...rest}
      style={outer}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
      onPress={(e) => {
        if (haptic) tap();
        onPress?.(e);
      }}
    >
      <Animated.View style={[inner as ViewStyle, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

/** Fades and lifts content in on mount, with an optional stagger delay. */
export function FadeIn({
  delay = 0,
  children,
  style,
}: {
  delay?: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 420,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: useNative,
    }).start();
  }, [delay, v]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [
            {
              translateY: v.interpolate({
                inputRange: [0, 1],
                outputRange: [12, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** A small dot with a soft ring breathing out of it: "this is live". */
export function Beacon({
  color = colors.blue,
  size = 8,
}: {
  color?: string;
  size?: number;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: 1800,
        easing: Easing.out(Easing.quad),
        useNativeDriver: useNative,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        style={{
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: color,
          opacity: v.interpolate({
            inputRange: [0, 1],
            outputRange: [0.55, 0],
          }),
          transform: [
            {
              scale: v.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 2.8],
              }),
            },
          ],
        }}
      />
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

/** A number that counts up to its value, so totals feel worked out rather than printed. */
export function CountUp({
  value,
  format,
  style,
}: {
  value: number;
  format: (n: number) => string;
  style?: StyleProp<TextStyle>;
}) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = from.current;
    const t0 = Date.now();
    let raf = 0;
    const step = () => {
      const p = Math.min(1, (Date.now() - t0) / 700);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(start + (value - start) * eased);
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  // Whole numbers while counting; the exact value (pence included) once it lands.
  return <Text style={style}>{format(shown === value ? value : Math.round(shown))}</Text>;
}

/** Gentle progress that eases to its new value. */
export function LiveBar({
  value,
  color = colors.blue,
  track = "rgba(255,255,255,0.12)",
  height = 4,
}: {
  value: number;
  color?: string;
  track?: string;
  height?: number;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: Math.max(0, Math.min(1, value)),
      duration: 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [value, v]);
  return (
    <View
      style={{
        height,
        borderRadius: height,
        backgroundColor: track,
        overflow: "hidden",
      }}
    >
      <Animated.View
        style={{
          height,
          borderRadius: height,
          backgroundColor: color,
          width: v.interpolate({
            inputRange: [0, 1],
            outputRange: ["0%", "100%"],
          }),
        }}
      />
    </View>
  );
}

/** The UniCircle mark (the app icon's ring and dot) with the name beside it. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: 7 }}
      accessibilityRole="image"
      accessibilityLabel="UniCircle"
    >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.navy,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: size * 0.62,
            height: size * 0.62,
            borderRadius: size,
            borderWidth: Math.max(1.5, size * 0.09),
            borderColor: colors.lavender,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: size * 0.2,
              height: size * 0.2,
              borderRadius: size,
              backgroundColor: colors.blue,
            }}
          />
        </View>
      </View>
      <Text
        style={{
          color: colors.ink,
          fontSize: size * 0.68,
          fontWeight: "800",
          letterSpacing: -0.3,
        }}
      >
        UniCircle
      </Text>
    </View>
  );
}

/**
 * A screen title, finished with a full stop in electric blue: a small circle, the
 * mark UniCircle signs every screen with.
 */
export function Title({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const text = children.replace(/[.!?]$/, "");
  // A touch smaller on the narrowest phones, so a greeting stays on two lines.
  const narrow = useWindowDimensions().width < 360;
  return (
    <Text style={[type.display, narrow && { fontSize: 28, lineHeight: 33, letterSpacing: -0.8 }, style]} accessibilityRole="header" accessibilityLabel={text}>
      {text}
      <Text style={{ color: colors.blue }}>.</Text>
    </Text>
  );
}

export function Screen({
  title,
  subtitle,
  right,
  children,
  scroll = true,
  contentStyle,
}: {
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const header = title ? (
    <>
      <View style={{ paddingHorizontal: space.xl, marginBottom: space.md }}>
        <Logo />
      </View>
      <View style={S().header}>
        <View style={{ flex: 1 }}>
          {subtitle ? (
            <Text style={[type.caption, { marginBottom: 4 }]}>{subtitle}</Text>
          ) : null}
          <Title>{title}</Title>
        </View>
        {right}
      </View>
    </>
  ) : null;
  if (!scroll) {
    return (
      <View style={[S().screen, { paddingTop: insets.top + space.md }]}>
        {header}
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      </View>
    );
  }
  return (
    <ScrollView
      style={S().screen}
      contentContainerStyle={[
        { paddingTop: insets.top + space.md, paddingBottom: 140 },
        contentStyle,
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {header}
      {/* Sections rise in one after another the first time a screen opens. */}
      {React.Children.map(children, (child, i) =>
        child ? <FadeIn delay={Math.min(i, 6) * 55}>{child}</FadeIn> : child,
      )}
    </ScrollView>
  );
}

export function Card({
  children,
  style,
  onPress,
  tone = "default",
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  tone?: "default" | "navy" | "lavender" | "blue";
}) {
  const toneStyle =
    tone === "navy"
      ? S().cardNavy
      : tone === "lavender"
        ? S().cardLavender
        : tone === "blue"
          ? S().cardBlue
          : S().cardDefault;
  if (onPress) {
    return (
      <PressableScale
        onPress={onPress}
        style={[S().card, toneStyle, style]}
        accessibilityRole="button"
      >
        {children}
      </PressableScale>
    );
  }
  return <View style={[S().card, toneStyle, style]}>{children}</View>;
}

export function Section({
  title,
  action,
  onAction,
  right,
  children,
  style,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  /** Something small instead of an action link, e.g. "2 of 5 done". */
  right?: React.ReactNode;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ marginTop: space.xxl }, style]}>
      <View style={S().sectionHead}>
        <Text style={type.heading} accessibilityRole="header">{title}</Text>
        {right ? right : action ? (
          <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button">
            <Text
              style={[type.caption, { color: colors.blue, fontWeight: "700" }]}
            >
              {action}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function Button({
  label,
  onPress,
  icon,
  variant = "primary",
  loading,
  disabled,
  style,
  small,
}: {
  label: string;
  onPress?: () => void;
  icon?: IconName;
  /** primary: navy. accent: blue, the main action on a navy hero card. light: white, a second action on a hero card. */
  variant?: "primary" | "secondary" | "ghost" | "accent" | "danger" | "light";
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const bg = {
    primary: colors.navy,
    secondary: colors.lavenderSoft,
    ghost: "transparent",
    accent: colors.blue,
    danger: colors.dangerSoft,
    light: "rgba(255,255,255,0.12)",
  }[variant];
  const fg = {
    primary: colors.white,
    secondary: colors.lavenderInk,
    ghost: colors.ink,
    accent: colors.white,
    danger: colors.danger,
    light: colors.white,
  }[variant];
  return (
    <PressableScale
      onPress={disabled || loading ? undefined : onPress}
      style={[
        S().button,
        small && S().buttonSmall,
        { backgroundColor: bg, opacity: disabled ? 0.45 : 1 },
        variant === "ghost" && { borderWidth: 1, borderColor: colors.border },
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!!disabled || !!loading}
      aria-busy={!!loading}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : icon ? (
        <Ionicons name={icon} size={small ? 16 : 18} color={fg} />
      ) : null}
      <Text
        style={[
          type.bodyStrong,
          { color: fg, fontSize: small ? 15 : 16, flexShrink: 1 },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

export function IconButton({
  icon,
  onPress,
  tone = "light",
  size = 44,
  label,
}: {
  icon: IconName;
  onPress?: () => void;
  tone?: "light" | "navy" | "clear";
  size?: number;
  label: string;
}) {
  const bg =
    tone === "navy"
      ? colors.navy
      : tone === "clear"
        ? "transparent"
        : colors.surface;
  return (
    <PressableScale
      onPress={onPress}
      style={[
        S().iconBtn,
        { width: size, height: size, backgroundColor: bg },
        tone === "light" && shadow,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons
        name={icon}
        size={size * 0.48}
        color={tone === "navy" ? colors.white : colors.ink}
      />
    </PressableScale>
  );
}

export function Chip({
  label,
  active,
  onPress,
  color,
  icon,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  color?: string;
  icon?: IconName;
}) {
  return (
    <PressableScale
      onPress={onPress}
      style={[
        S().chip,
        active
          ? { backgroundColor: colors.navy, borderColor: colors.navy }
          : null,
      ]}
    >
      {color ? <View style={[S().dot, { backgroundColor: color }]} /> : null}
      {icon ? (
        <Ionicons
          name={icon}
          size={16}
          color={active ? colors.white : colors.ink}
        />
      ) : null}
      <Text
        style={[
          type.caption,
          {
            color: active ? colors.white : colors.ink,
            fontWeight: "600",
            fontSize: 15,
          },
        ]}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

export function Tag({
  label,
  color = colors.lavenderInk,
  bg = colors.lavenderSoft,
}: {
  label: string;
  color?: string;
  bg?: string;
}) {
  return (
    <View style={[S().tag, { backgroundColor: bg }]}>
      <Text
        style={{ fontSize: 13, fontWeight: "700", color, letterSpacing: 0.1 }}
      >
        {label}
      </Text>
    </View>
  );
}

/** Segmented control with a sliding indicator. */
/**
 * Marks which of a set of options is chosen. On a phone this is accessibilityState, so VoiceOver
 * says "selected". React Native Web ignores accessibilityState, so the web build gets the ARIA
 * attribute that fits the element's role instead.
 */
export function chosen(on: boolean, role: 'button' | 'tab' | 'radio' | 'checkbox' = 'button'): object {
  if (Platform.OS !== 'web') return { accessibilityState: role === 'checkbox' ? { checked: on } : { selected: on } };
  return role === 'button' ? { 'aria-pressed': on } : role === 'tab' ? { 'aria-selected': on } : { 'aria-checked': on };
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: T[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [width, setWidth] = useState(0);
  const idx = Math.max(0, options.indexOf(value));
  const x = useRef(new Animated.Value(idx)).current;
  useEffect(() => {
    Animated.spring(x, {
      toValue: idx,
      useNativeDriver: useNative,
      speed: 22,
      bounciness: 4,
    }).start();
  }, [idx, x]);
  const seg = width ? (width - 8) / options.length : 0;
  // Narrow segments (three on a small phone) get slightly smaller text, so no word is cut off.
  const fontSize = seg && seg < 96 ? 13.5 : 15;
  return (
    <View
      style={[S().segmented, style]}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      {seg > 0 && (
        <Animated.View
          style={[
            S().segIndicator,
            {
              width: seg,
              transform: [{ translateX: Animated.multiply(x, seg) }],
            },
          ]}
        />
      )}
      {options.map((o) => (
        <Pressable
          key={o}
          style={S().segItem}
          onPress={() => {
            tap();
            onChange(o);
          }}
          accessibilityRole="tab"
          {...chosen(o === value, 'tab')}
        >
          <Text
            style={[
              type.caption,
              {
                fontWeight: "700",
                fontSize,
                color: o === value ? colors.ink : colors.textMuted,
              },
            ]}
            numberOfLines={1}
          >
            {o}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function ProgressBar({
  value,
  color = colors.blue,
  track = colors.lavenderSoft,
  height = 6,
}: {
  value: number;
  color?: string;
  track?: string;
  height?: number;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: Math.max(0, Math.min(1, value)),
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [value, v]);
  return (
    <View
      style={{
        height,
        borderRadius: height,
        backgroundColor: track,
        overflow: "hidden",
      }}
    >
      <Animated.View
        style={{
          height,
          borderRadius: height,
          backgroundColor: color,
          width: v.interpolate({
            inputRange: [0, 1],
            outputRange: ["0%", "100%"],
          }),
        }}
      />
    </View>
  );
}

/** Segmented ring built from views (no SVG dependency). */
export function Ring({
  value,
  size = 64,
  label,
  color = colors.blue,
  dark,
}: {
  value: number;
  size?: number;
  label?: string;
  color?: string;
  dark?: boolean;
}) {
  const segments = 24;
  const filled = Math.round(Math.max(0, Math.min(1, value)) * segments);
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {Array.from({ length: segments }).map((_, i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            width: 3,
            height: size * 0.16,
            borderRadius: 2,
            backgroundColor:
              i < filled
                ? color
                : dark
                  ? "rgba(255,255,255,0.15)"
                  : colors.lavenderSoft,
            transform: [
              { rotate: `${(i / segments) * 360}deg` },
              { translateY: -size * 0.42 },
            ],
          }}
        />
      ))}
      <Text
        style={{
          fontSize: Math.max(12, size * 0.26),
          fontWeight: "800",
          color: dark ? colors.white : colors.ink,
        }}
      >
        {label ?? `${Math.round(value * 100)}%`}
      </Text>
    </View>
  );
}

export function Avatar({
  name,
  color = colors.lavender,
  size = 40,
  ring,
  photo,
}: {
  name: string;
  color?: string;
  size?: number;
  ring?: boolean;
  photo?: string;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: ring ? 2 : 0,
        borderColor: colors.white,
        overflow: "hidden",
      }}
    >
      {photo ? (
        <Image
          source={{ uri: photo }}
          style={{ width: size, height: size }}
          accessibilityLabel={`${name}'s photo`}
        />
      ) : (
        <Text
          style={{
            color: colors.white,
            fontWeight: "800",
            fontSize: size * 0.36,
            letterSpacing: 0.3,
          }}
        >
          {initials || "•"}
        </Text>
      )}
    </View>
  );
}

export function Input({
  label,
  style,
  ...rest
}: TextInputProps & { label?: string }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ marginBottom: space.xl }}>
      {label ? (
        <Text style={[type.micro, { marginBottom: 8 }]}>{label}</Text>
      ) : null}
      <TextInput
        placeholderTextColor={colors.textFaint}
        {...rest}
        onFocus={(e) => {
          setFocus(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocus(false);
          rest.onBlur?.(e);
        }}
        style={[
          S().input,
          focus && { borderColor: colors.blue },
          rest.multiline && {
            minHeight: 120,
            textAlignVertical: "top",
            paddingTop: 14,
            lineHeight: 23,
          },
          style,
        ]}
      />
    </View>
  );
}

export function Empty({
  icon,
  title,
  body,
  action,
  onAction,
  flush,
}: {
  icon: IconName;
  title: string;
  body: string;
  action?: string;
  onAction?: () => void;
  /** Inside something that already has side padding: drop its own side margin. */
  flush?: boolean;
}) {
  return (
    <View style={[S().empty, flush && { marginHorizontal: 0 }]}>
      <View style={S().emptyIcon}>
        <Ionicons name={icon} size={26} color={colors.lavenderInk} />
      </View>
      <Text style={[type.subheading, { textAlign: "center" }]}>{title}</Text>
      <Text
        style={[
          type.caption,
          { textAlign: "center", marginTop: 4, lineHeight: 21 },
        ]}
      >
        {body}
      </Text>
      {action ? (
        <Button
          label={action}
          onPress={onAction}
          small
          style={{ marginTop: space.lg }}
        />
      ) : null}
    </View>
  );
}

export function ModuleDot({
  color,
  size = 10,
}: {
  color: string;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
      }}
    />
  );
}

export function Row({
  children,
  style,
  gap = space.sm,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
}) {
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap }, style]}>
      {children}
    </View>
  );
}

/** Sheet-style header for modal / pushed screens. */
export function SheetHeader({
  title,
  onClose,
  right,
  closeIcon = "chevron-down",
}: {
  title: string;
  onClose: () => void;
  right?: React.ReactNode;
  closeIcon?: IconName;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[S().sheetHeader, { paddingTop: Math.max(insets.top, space.md) }]}
    >
      <IconButton icon={closeIcon} onPress={onClose} label={closeIcon === "chevron-back" ? "Back" : "Close"} size={44} />
      <Text
        style={[type.subheading, { flex: 1, textAlign: "center" }]}
        numberOfLines={1}
      >
        {title}
      </Text>
      <View style={{ minWidth: 44, alignItems: "flex-end" }}>{right}</View>
    </View>
  );
}

/** Pulsing dot used for "AI is thinking" and live recording states. */
export function Pulse({
  color = colors.blue,
  size = 8,
}: {
  color?: string;
  size?: number;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: 1,
          duration: 700,
          useNativeDriver: useNative,
        }),
        Animated.timing(v, {
          toValue: 0,
          duration: 700,
          useNativeDriver: useNative,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: color,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
        transform: [
          {
            scale: v.interpolate({
              inputRange: [0, 1],
              outputRange: [0.85, 1.15],
            }),
          },
        ],
      }}
    />
  );
}

/** A grouped list: one bordered card with hairline dividers. Calmer than a stack of separate cards. */
export function Group({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View
      style={[
        {
          marginHorizontal: space.xl,
          backgroundColor: colors.surface,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: colors.border,
          overflow: "hidden",
        },
        style,
      ]}
    >
      {items.map((c, i) => (
        <View key={i}>
          {/* Inset divider: only the line is indented, never the row's content. */}
          {i ? (
            <View
              style={{
                height: StyleSheet.hairlineWidth * 2,
                backgroundColor: colors.border,
                marginLeft: space.lg,
              }}
            />
          ) : null}
          {c}
        </View>
      ))}
    </View>
  );
}

export function ListItem({
  title,
  subtitle,
  eyebrow,
  eyebrowColor = colors.textMuted,
  left,
  right,
  onPress,
  chevron = !!onPress,
  done,
  subtitleStrong,
  accessibilityLabel,
  below,
  subtitleLines = 2,
}: {
  title: string;
  subtitle?: string;
  /** How many lines the subtitle may wrap to before it's cut off. */
  subtitleLines?: number;
  /** A short coloured line above the title, e.g. "In 4 days". */
  eyebrow?: string;
  eyebrowColor?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  /** Ticked off: the title is struck through and dimmed. */
  done?: boolean;
  /** Draws the subtitle in the main text colour, e.g. an unread message. */
  subtitleStrong?: boolean;
  accessibilityLabel?: string;
  /** Extra content under the subtitle, e.g. a progress line. */
  below?: React.ReactNode;
}) {
  const body = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingVertical: 18,
        paddingRight: space.lg,
        paddingLeft: 0,
        minHeight: 70,
      }}
    >
      {left}
      <View style={{ flex: 1 }}>
        {eyebrow ? (
          <Text
            style={[
              type.caption,
              { color: eyebrowColor, fontWeight: "700", marginBottom: 2 },
            ]}
            numberOfLines={1}
          >
            {eyebrow}
          </Text>
        ) : null}
        <Text
          style={[
            type.bodyStrong,
            done && { color: colors.textMuted, textDecorationLine: "line-through" },
          ]}
          numberOfLines={2}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[
              type.caption,
              { marginTop: 3 },
              subtitleStrong && { color: colors.ink, fontWeight: "700" },
            ]}
            numberOfLines={subtitleLines}
          >
            {subtitle}
          </Text>
        ) : null}
        {below}
      </View>
      {right}
      {chevron ? (
        <Ionicons name="chevron-forward" size={17} color={colors.textFaint} />
      ) : null}
    </View>
  );
  const pad = { paddingLeft: space.lg };
  if (!onPress) return <View style={pad}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        pad,
        pressed && { backgroundColor: colors.surfaceAlt },
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {body}
    </Pressable>
  );
}

/** Small rounded icon tile used at the start of list rows. */
export function IconTile({
  icon,
  color = colors.lavenderInk,
  bg = colors.lavenderSoft,
  size = 40,
}: {
  icon: IconName;
  color?: string;
  bg?: string;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={icon} size={size * 0.48} color={color} />
    </View>
  );
}

/**
 * Text for the navy hero card at the top of a tab. Every tab's hero uses these three, so the
 * eyebrow, the big line and the supporting line look the same everywhere.
 */
export function HeroEyebrow({
  children,
  color = colors.lavender,
  style,
}: {
  children: React.ReactNode;
  color?: string;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text style={[{ color, fontWeight: "600", fontSize: 15, lineHeight: 21 }, style]} numberOfLines={1}>
      {children}
    </Text>
  );
}

export function HeroTitle({
  children,
  style,
  lines = 2,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  lines?: number;
}) {
  return (
    <Text
      style={[
        { color: colors.white, fontSize: 26, lineHeight: 31, fontWeight: "800", letterSpacing: -0.7, marginTop: space.md },
        style,
      ]}
      numberOfLines={lines}
    >
      {children}
    </Text>
  );
}

export function HeroText({
  children,
  style,
  lines,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  lines?: number;
}) {
  return (
    <Text
      style={[{ color: "rgba(255,255,255,0.76)", fontSize: 15, lineHeight: 21, marginTop: 6 }, style]}
      numberOfLines={lines}
    >
      {children}
    </Text>
  );
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A small calendar leaf: month above the day number. Used at the start of dated rows and cards. */
export function DateTile({ date, color = colors.lavenderInk }: { date: string | Date; color?: string }) {
  const d = typeof date === "string" ? new Date(date) : date;
  return (
    <View
      style={{
        width: 44,
        height: 48,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceAlt,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: 12.5, fontWeight: "800", letterSpacing: 0.4, color }}>{MONTHS_SHORT[d.getMonth()].toUpperCase()}</Text>
      <Text style={{ fontSize: 20, lineHeight: 23, fontWeight: "800", letterSpacing: -0.4, color: colors.ink }}>{d.getDate()}</Text>
    </View>
  );
}

/** A round tick box. Springs and plays a haptic when ticked. */
export function Check({
  done,
  onPress,
  label,
  color = colors.success,
  size = 26,
}: {
  done: boolean;
  onPress: () => void;
  label: string;
  color?: string;
  size?: number;
}) {
  const s = useRef(new Animated.Value(1)).current;
  const press = () => {
    tap();
    Animated.sequence([
      Animated.timing(s, { toValue: 0.8, duration: 80, useNativeDriver: useNative }),
      Animated.spring(s, { toValue: 1, friction: 4, tension: 160, useNativeDriver: useNative }),
    ]).start();
    onPress();
  };
  return (
    <Pressable
      onPress={press}
      hitSlop={10}
      accessibilityRole="checkbox"
      aria-checked={done}
      accessibilityLabel={label}
    >
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: done ? 0 : 2,
          borderColor: colors.textFaint,
          backgroundColor: done ? color : "transparent",
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scale: s }],
        }}
      >
        {done ? <Ionicons name="checkmark" size={size * 0.62} color={colors.white} /> : null}
      </Animated.View>
    </Pressable>
  );
}

/**
 * A square-ish shortcut card, used in pairs (e.g. Record lecture / Ask AI). Fixed height, so a
 * pair always lines up whatever the text.
 */
export function Tile({
  icon,
  title,
  body,
  onPress,
  tone = "default",
}: {
  icon: IconName;
  title: string;
  body: string;
  onPress: () => void;
  tone?: "default" | "navy" | "lavender";
}) {
  const fg = tone === "navy" ? colors.white : colors.ink;
  const sub = tone === "navy" ? "rgba(255,255,255,0.68)" : colors.textMuted;
  const ic = tone === "navy" ? colors.lavender : colors.lavenderInk;
  return (
    <Card tone={tone} onPress={onPress} style={{ flexGrow: 1, flexBasis: 140, height: TILE_HEIGHT, justifyContent: "space-between" }}>
      <Ionicons name={icon} size={22} color={ic} />
      <View>
        <Text style={{ color: fg, fontSize: 16, fontWeight: "600", lineHeight: 22 }} numberOfLines={1}>
          {title}
        </Text>
        <Text style={{ color: sub, fontSize: 14, lineHeight: 20, marginTop: 2 }} numberOfLines={1}>
          {body}
        </Text>
      </View>
    </Card>
  );
}
export const TILE_HEIGHT = 128;

/** Styles are rebuilt when the theme changes, since StyleSheet values are fixed at creation. */
const makeStyles = () =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg },
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: space.xl,
      paddingTop: space.md,
      marginBottom: space.xl,
      gap: space.md,
    },
    card: { borderRadius: radius.lg, padding: space.lg },
    cardDefault: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardNavy: { backgroundColor: colors.navy },
    cardLavender: { backgroundColor: colors.lavenderSoft },
    cardBlue: { backgroundColor: colors.blueSoft },
    sectionHead: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      paddingHorizontal: space.xl,
      marginBottom: space.md,
    },
    button: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      height: 54,
      borderRadius: radius.pill,
      paddingHorizontal: space.xl,
    },
    buttonSmall: { height: 44, paddingHorizontal: space.lg },
    iconBtn: {
      borderRadius: radius.pill,
      alignItems: "center",
      justifyContent: "center",
    },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      height: 40,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    dot: { width: 8, height: 8, borderRadius: 4 },
    tag: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.pill,
      alignSelf: "flex-start",
    },
    segmented: {
      flexDirection: "row",
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.pill,
      padding: 4,
      height: 46,
    },
    segIndicator: {
      position: "absolute",
      top: 4,
      left: 4,
      bottom: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      ...shadow,
    },
    segItem: { flex: 1, alignItems: "center", justifyContent: "center" },
    input: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 16,
      height: 52,
      fontSize: 16,
      color: colors.text,
    },
    empty: {
      alignItems: "center",
      padding: space.xxl,
      marginHorizontal: space.xl,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: colors.lavender,
    },
    emptyIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.lavenderSoft,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: space.md,
    },
    sheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: space.lg,
      paddingBottom: space.md,
      gap: space.md,
      backgroundColor: colors.bg,
    },
  });

let cachedFor = "";
let cached = makeStyles();
function S() {
  if (cachedFor !== colors.bg) {
    cachedFor = colors.bg;
    cached = makeStyles();
  }
  return cached;
}
