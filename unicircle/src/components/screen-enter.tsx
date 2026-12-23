import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform } from 'react-native';

/** Routes that open as sheets from the bottom. */
const SHEETS = new Set(['ask', 'record', 'add', 'class/[id]', 'flatmates/setup', 'money/setup', 'money/spend', 'money/save', 'money/links', 'money/balance', 'money/flow']);

/**
 * Phones animate screens natively. In the browser the stack just swaps them,
 * so give each new screen the same feel: sheets rise from the bottom, pages slide in from the right.
 */
export function ScreenEnter({ name, children }: { name: string; children: React.ReactElement }) {
  const v = useRef(new Animated.Value(name === '(tabs)' ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: SHEETS.has(name) ? 340 : 280, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: false }).start();
  }, [v, name]);
  if (Platform.OS !== 'web' || name === '(tabs)') return children;
  const sheet = SHEETS.has(name);
  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [sheet ? 0.4 : 0.6, 1] }),
        transform: [sheet ? { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) } : { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** Switching tabs: the new tab settles in with a quick, light fade instead of snapping. */
export function TabEnter({ navigation, children }: { navigation: { addListener: (e: 'focus', cb: () => void) => () => void }; children: React.ReactElement }) {
  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (first.current) return void (first.current = false);
        v.setValue(0);
        Animated.timing(v, { toValue: 1, duration: 240, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: Platform.OS !== 'web' }).start();
      }),
    [navigation, v],
  );
  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}
