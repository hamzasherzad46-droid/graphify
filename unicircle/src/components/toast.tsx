import { useEffect, useRef } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hideToast, useToast } from '@/lib/toast';
import { colors, radius, shadow, space } from '@/lib/theme';

/** The confirmation banner. Rendered once, above every screen. */
export function ToastHost() {
  const t = useToast();
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(-120)).current;

  useEffect(() => {
    Animated.spring(y, { toValue: t ? 0 : -160, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
  }, [t?.id, y]);

  return (
    <Animated.View
      pointerEvents={t ? 'box-none' : 'none'}
      style={{ position: 'absolute', top: insets.top + space.sm, left: space.lg, right: space.lg, zIndex: 100, transform: [{ translateY: y }] }}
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
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={20} color={colors.white} />
          </View>
          <Pressable style={{ flex: 1 }} onPress={hideToast}>
            <Text style={{ color: colors.white, fontSize: 16, fontWeight: '700' }}>{t.title}</Text>
            {t.body ? (
              <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 13, marginTop: 2 }} numberOfLines={3}>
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
              <Text style={{ color: colors.white, fontSize: 13, fontWeight: '700' }}>{t.action.label}</Text>
            </Pressable>
          )}
        </View>
      )}
    </Animated.View>
  );
}
