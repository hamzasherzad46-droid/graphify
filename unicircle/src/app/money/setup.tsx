import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Row, SheetHeader } from '@/components/ui';
import { BigAmount, DayPicker, FlowList, Note, toPounds } from '@/components/money';
import { actions, getState, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { gbp } from '@/lib/money';
import { dayNo, dayNoOf, lastCheck, nextOf } from '@/lib/safe-spend';
import type { Money } from '@/data/types';

const FOOD = [20, 25, 30, 35, 40, 50];

/** What they've really been spending on food shops, if they've been adding them. */
function usualFood(m: Money): number | null {
  const since = Date.now() - 28 * 86_400_000;
  const shops = m.spends.filter((x) => x.category === 'Food shop' && Date.parse(x.at) >= since);
  if (shops.length < 3) return null;
  const first = Math.min(...shops.map((x) => Date.parse(x.at)));
  const weeks = Math.max(2, (Date.now() - first) / (7 * 86_400_000));
  return Math.max(10, Math.round(shops.reduce((a, x) => a + x.amount, 0) / weeks / 5) * 5);
}

/** First run: four short questions, then one number. Each answer is kept as it's given. */
export default function MoneySetup() {
  const s = useApp();
  const m = s.money;
  const insets = useSafeAreaInsets();
  const now = new Date();
  const [step, setStep] = useState(() => (lastCheck(getState().money) ? 1 : 0));
  const [text, setText] = useState('');
  const [minus, setMinus] = useState(false);
  const [nothing, setNothing] = useState(!!m.lastUntil);
  const usual = usualFood(m);
  const [food, setFood] = useState(String(m.foodWeekly ?? usual ?? 35));
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));

  const flows = m.flows || [];
  const sureIn = flows.some((f) => f.kind === 'in' && !f.maybe && (nextOf(f, new Date(now.getTime() + 86_400_000)) ?? 0) > dayNo(now));
  const anyOut = flows.some((f) => f.kind === 'out');
  const until = m.lastUntil && dayNoOf(m.lastUntil) >= dayNo(now) ? m.lastUntil : null;

  const next = () => {
    if (step === 0) actions.recordBalance(toPounds(text) * (minus ? -1 : 1));
    if (step === 1 && !nothing && m.lastUntil) actions.setPlan({ lastUntil: undefined });
    if (step === 3) {
      actions.setPlan({ foodWeekly: toPounds(food) });
      return close();
    }
    setStep(step + 1);
  };
  const ready = [text !== '' && text !== '.', sureIn || (nothing && !!until), true, toPounds(food) > 0][step];
  const label = ['Next', 'Next', anyOut ? 'Next' : 'I don’t have any', 'Show my number'][step];

  const heads = [
    { title: 'What’s in your account?', body: 'Open your bank app and type what it says is available.' },
    { title: 'When does money come in?', body: 'Your student loan, wages, money from family. The date matters as much as the amount.' },
    { title: 'What has to go out?', body: 'Rent, and every bill with a date. These are taken off before anything counts as yours to spend.' },
    { title: 'How much is food each week?', body: usual ? `Your food shops have been about ${gbp(usual)} a week. This is kept back every week until your next money.` : 'Your weekly shop. A guess is fine. This is kept back every week until your next money.' },
  ];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={`Step ${step + 1} of 4`} onClose={step > 0 ? () => setStep(step - 1) : close} closeIcon={step > 0 ? 'chevron-back' : 'chevron-down'} />
      <Row gap={6} style={{ paddingHorizontal: space.xl, marginTop: space.xs }}>
        {heads.map((h, i) => (
          <View key={h.title} style={{ flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: i <= step ? colors.blue : colors.surfaceAlt }} />
        ))}
      </Row>
      <ScrollView key={step} contentContainerStyle={{ paddingTop: space.xl, paddingBottom: space.xl }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingHorizontal: space.xl, marginBottom: space.xl }}>
          <Text style={type.title} accessibilityRole="header">
            {heads[step].title}
          </Text>
          <Text style={[type.body, { color: colors.textMuted, marginTop: space.sm }]}>{heads[step].body}</Text>
        </View>

        {step === 0 ? (
          <View style={{ paddingHorizontal: space.xl }}>
            <BigAmount value={text} onChange={setText} label="Balance in pounds" autoFocus minus={minus} />
            <Row style={{ justifyContent: 'center', marginTop: space.md, marginBottom: space.xl }}>
              <Chip label="I’m overdrawn" active={minus} onPress={() => setMinus((v) => !v)} />
            </Row>
            <Note icon="lock-closed-outline">Your balance stays on this phone. We’re not connected to your bank and never see your account.</Note>
          </View>
        ) : null}

        {step === 1 ? (
          <>
            <FlowList kind="in" flows={flows} home={m.home} />
            {sureIn ? null : (
              <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
                <Row>
                  <Chip label="No more money is coming" active={nothing} onPress={() => setNothing((v) => !v)} />
                </Row>
                {nothing ? (
                  <>
                    <Text style={[type.bodyStrong, { marginTop: space.lg, marginBottom: space.md }]}>What day does your money have to last until?</Text>
                    <DayPicker value={until} onChange={(d) => actions.setPlan({ lastUntil: d })} min={now} />
                  </>
                ) : null}
              </View>
            )}
          </>
        ) : null}

        {step === 2 ? <FlowList kind="out" flows={flows} /> : null}

        {step === 3 ? (
          <View style={{ paddingHorizontal: space.xl }}>
            <BigAmount value={food} onChange={setFood} label="Food a week in pounds" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center', marginTop: space.lg }}>
              {FOOD.map((n) => (
                <Chip key={n} label={gbp(n)} active={toPounds(food) === n} onPress={() => setFood(String(n))} />
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + space.md, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Button label={label} disabled={!ready} onPress={next} />
      </View>
    </KeyboardAvoidingView>
  );
}
