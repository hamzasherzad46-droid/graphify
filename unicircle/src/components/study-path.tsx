import { Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PressableScale } from './ui';
import { colors, radius } from '@/lib/theme';
import type { Step, StepKey } from '@/lib/study';

/**
 * Recorded → Summary → Flashcards → Quiz, as four connected dots. Done steps are ticked, the next
 * step is ringed in blue, later ones are grey. Tapping a step opens it.
 */
export function Stepper({ steps, onStep, dark, details = true }: { steps: Step[]; onStep?: (k: StepKey) => void; dark?: boolean; details?: boolean }) {
  const nextIdx = steps.findIndex((x) => !x.done);
  // Four labels side by side: a touch smaller on the narrowest phones so "Summary" still fits.
  const small = useWindowDimensions().width < 360;
  const doneBg = dark ? '#5BE3A1' : colors.success;
  const line = (on: boolean) => (on ? doneBg : dark ? 'rgba(255,255,255,0.16)' : colors.border);
  return (
    <View style={{ flexDirection: 'row' }} accessibilityLabel={`${steps.filter((x) => x.done).length} of ${steps.length} steps done`}>
      {steps.map((st, i) => {
        const current = i === nextIdx;
        const size = 30;
        const circle = st.done
          ? { backgroundColor: doneBg, borderWidth: 0 }
          : current
            ? { backgroundColor: dark ? 'rgba(255,255,255,0.1)' : colors.blueSoft, borderWidth: 2, borderColor: dark ? colors.white : colors.blue }
            : { backgroundColor: dark ? 'rgba(255,255,255,0.08)' : colors.surfaceAlt, borderWidth: 0 };
        const num = current ? (dark ? colors.white : colors.blue) : dark ? 'rgba(255,255,255,0.5)' : colors.textFaint;
        const label = dark ? (st.done || current ? colors.white : 'rgba(255,255,255,0.6)') : st.done || current ? colors.ink : colors.textMuted;
        const sub = dark ? 'rgba(255,255,255,0.6)' : colors.textMuted;
        const body = (
          <View style={{ alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
              <View style={{ flex: 1, height: 2, backgroundColor: i === 0 ? 'transparent' : line(steps[i - 1].done && (st.done || current)) }} />
              <View style={[{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }, circle]}>
                {st.done ? (
                  <Ionicons name="checkmark" size={17} color={dark ? colors.navy : colors.white} />
                ) : (
                  <Text style={{ color: num, fontWeight: '800', fontSize: 14 }}>{i + 1}</Text>
                )}
              </View>
              <View style={{ flex: 1, height: 2, backgroundColor: i === steps.length - 1 ? 'transparent' : line(st.done) }} />
            </View>
            <Text style={{ color: label, fontSize: small ? 13 : 14, fontWeight: '700', marginTop: 8, alignSelf: 'stretch', textAlign: 'center', paddingHorizontal: 2 }} numberOfLines={1}>
              {st.label}
            </Text>
            {details ? (
              <Text style={{ color: sub, fontSize: 13, lineHeight: 17, marginTop: 1, alignSelf: 'stretch', textAlign: 'center', paddingHorizontal: 2 }} numberOfLines={1}>
                {st.detail}
              </Text>
            ) : null}
          </View>
        );
        return onStep ? (
          <PressableScale
            key={st.key}
            onPress={() => onStep(st.key)}
            haptic={false}
            scaleTo={0.94}
            style={{ flex: 1 }}
            accessibilityLabel={`${st.label}: ${st.done ? 'done' : current ? 'next' : 'to do'}, ${st.detail}`}
          >
            {body}
          </PressableScale>
        ) : (
          <View key={st.key} style={{ flex: 1 }}>
            {body}
          </View>
        );
      })}
    </View>
  );
}

/** The same path as four small bars and a few words, for list rows. */
export function PathBars({ steps }: { steps: Step[] }) {
  const done = steps.filter((x) => x.done).length;
  const next = steps.find((x) => !x.done);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }} accessibilityLabel={`${done} of ${steps.length} steps done`}>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {steps.map((st) => (
          <View key={st.key} style={{ width: 14, height: 5, borderRadius: radius.pill, backgroundColor: st.done ? colors.success : colors.border }} />
        ))}
      </View>
      <Text style={{ fontSize: 14, fontWeight: '600', color: next ? colors.textMuted : colors.success }} numberOfLines={1}>
        {next ? `Next: ${next.key === 'cards' ? 'flashcards' : next.label.toLowerCase()}` : 'Study path done'}
      </Text>
    </View>
  );
}
