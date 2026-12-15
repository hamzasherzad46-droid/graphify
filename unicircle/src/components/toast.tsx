import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hideToast, useToast } from '@/lib/toast';
import { colors, radius, shadow, space } from '@/lib/theme';

/** The confirmation banner. Rendered once, above every screen. */
export function ToastHost() {
  const live = useToast();
  const insets = useSafeAreaInsets();
  // Keep the last toast on screen while it glides away, so leaving is as smooth as arriving.
  const [t, setShown] = useState(live);
  const p = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (live) {
      setShown(live);
      p.setValue(0);
      Animated.timing(p, { toValue: 1, duration: 380, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start();
    } else {
      Animated.timing(p, { toValue: 0, duration: 260, easing: Easing.bezier(0.4, 0, 1, 1), useNativeDriver: true }).start(({ finished }) => {
        if (finished) setShown(null);
      });
    }
  }, [live?.id, p]);

  return (
    <Animated.View
      pointerEvents={live ? 'box-none' : 'none'}
      style={{
        position: 'absolute',
        top: insets.top + space.sm,
        left: space.lg,
        right: space.lg,
        zIndex: 100,
        opacity: p,
        transform: [
          { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] }) },
          { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
        ],
      }}
    >
      {t && (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
            padding: space.lg,
            borderRadius: radius.lg,
            backgroundColor: colors.navy,
            maxWidth: 430,
            alignSelf: 'center',
            width: '100%',
            ...(shadow as object),
          }}
        >
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.icon ? 'rgba(255,255,255,0.14)' : colors.success, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={(t.icon ?? 'checkmark') as never} size={t.icon ? 17 : 20} color={colors.white} />
          </View>
          <Pressable style={{ flex: 1 }} onPress={hideToast}>
            <Text style={{ color: colors.white, fontSize: 16, fontWeight: '700' }}>{t.title}</Text>
            {t.body ? (
              <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 14, marginTop: 2 }} numberOfLines={3}>
                {t.body}
              </Text>
            ) : null}
          </Pressable>
          {t.action && (
            <Pressable
              onPress={() => {
                hideToast();
                t.action!.onPress();
              }}
              hitSlop={8}
              style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.14)' }}
            >
              <Text style={{ color: colors.white, fontSize: 14, fontWeight: '700' }}>{t.action.label}</Text>
            </Pressable>
          )}
        </View>
      )}
    </Animated.View>
  );
}
