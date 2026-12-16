import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Chip, Row, Segmented, SheetHeader } from '@/components/ui';
import { MoneyInput } from '@/components/money';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { budget, fromMonthly, gbp, monthly, paysMonthly } from '@/lib/money';
import { uid } from '@/lib/id';
import type { Freq, Money, MoneyLine } from '@/data/types';

type Mode = 'Pick a number' | 'Work it out';
type Key = 'sf' | 'job' | 'other' | 'rent' | 'bills';
interface Field {
  key: Key;
  kind: 'income' | 'cost';
  label: string;
  icon: string;
  freq: Freq;
  hint: string;
}

const QUICK = [50, 75, 100, 150];
const LABEL: Record<Key, string> = { sf: 'Student Finance', job: 'Part-time job', other: 'Family & other', rent: 'Rent', bills: 'Bills & phone' };
/** Old budget lines that are now part of weekly spending, so they aren't counted twice. */
const NOW_WEEKLY = new Set(['Groceries', 'Travel']);

function fields(m: Money, rentFreq: Freq): Field[] {
  const monthlyLoan = paysMonthly(m.home);
  return [
    { key: 'sf', kind: 'income', label: LABEL.sf, icon: 'school-outline', freq: monthlyLoan ? 'month' : 'term', hint: monthlyLoan ? 'Your loan each month' : 'Each payment. You get 3 a year.' },
    { key: 'job', kind: 'income', label: LABEL.job, icon: 'briefcase-outline', freq: 'week', hint: 'Per week, after tax' },
    { key: 'other', kind: 'income', label: LABEL.other, icon: 'people-outline', freq: 'month', hint: 'Per month, e.g. from family or a bursary' },
    { key: 'rent', kind: 'cost', label: LABEL.rent, icon: 'home-outline', freq: rentFreq, hint: rentFreq === 'week' ? 'Per week' : 'Per month' },
    { key: 'bills', kind: 'cost', label: LABEL.bills, icon: 'flash-outline', freq: 'month', hint: 'Per month: energy, Wi-Fi, phone, subscriptions. Skip anything your rent covers.' },
  ];
}

/** Fill the calculator from an older, longer budget, so nothing has to be typed again. */
function prefill(m: Money, f: Field[]): Record<Key, string> {
  const per: Record<Key, number> = { sf: 0, job: 0, other: 0, rent: 0, bills: 0 };
  for (const l of m.lines) {
    if (NOW_WEEKLY.has(l.label)) continue;
    const k: Key =
      l.label === 'Student Finance' ? 'sf' : l.label === 'Part-time job' ? 'job' : l.label === 'Rent' ? 'rent' : l.kind === 'income' ? 'other' : 'bills';
    per[k] += monthly(l);
  }
  const out = {} as Record<Key, string>;
  for (const x of f) {
    const v = per[x.key] ? Math.round(fromMonthly(per[x.key], x.freq) * 100) / 100 : 0;
    out[x.key] = v ? String(v) : '';
  }
  return out;
}

/** The weekly budget: one number for food, travel and fun, typed in or worked out. */
export default function BudgetSetup() {
  const s = useApp();
  const m = s.money;
  const insets = useSafeAreaInsets();
  const narrow = useWindowDimensions().width < 360;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));

  const [mode, setMode] = useState<Mode>(m.weekly || !m.lines.length ? 'Pick a number' : 'Work it out');
  const [weekly, setWeekly] = useState(m.weekly ? String(m.weekly) : '');
  const oldRent = m.lines.find((l) => l.label === 'Rent');
  const [rentFreq, setRentFreq] = useState<Freq>(oldRent?.freq === 'month' ? 'month' : 'week');
  const f = fields(m, rentFreq);
  const [vals, setVals] = useState<Record<Key, string>>(() => {
    const p = prefill(m, f);
    if (!p.rent && s.myFlatmate?.budgetMax) p.rent = String(s.myFlatmate.budgetMax);
    return p;
  });

  const lines: MoneyLine[] = f
    .filter((x) => Number(vals[x.key]) > 0)
    .map((x) => ({ id: uid('ml'), kind: x.kind, label: x.label, icon: x.icon, freq: x.freq, amount: Number(vals[x.key]) }));
  const b = budget({ lines, saveMonthly: 0 });
  const hasIncome = lines.some((l) => l.kind === 'income');
  const typed = Number(weekly) || 0;
  const ready = mode === 'Pick a number' ? typed > 0 : hasIncome;

  const save = () => {
    if (mode === 'Pick a number') {
      actions.setWeekly(typed);
      showToast({ title: 'Budget set', body: `${gbp(typed)} a week for food, travel and fun.` });
    } else {
      actions.setBudgetLines(lines);
      showToast({
        title: 'Budget set',
        body: b.leftWeekly >= 0 ? `${gbp(b.leftWeekly)} a week for food, travel and fun.` : `Your rent and bills are ${gbp(-b.left)} a month more than you get. See Extra money & help on the Money tab.`,
      });
    }
    close();
  };

  const row = (x: Field) => (
    <View key={x.key} style={{ paddingVertical: space.md }}>
      <Row gap={space.md}>
        <Ionicons name={x.icon as never} size={20} color={x.kind === 'income' ? colors.success : colors.textMuted} />
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong}>{x.label}</Text>
          <Text style={type.caption}>{x.hint}</Text>
        </View>
        <MoneyInput value={vals[x.key]} onChange={(v) => setVals({ ...vals, [x.key]: v })} width={narrow ? 96 : 110} />
      </Row>
      {x.key === 'rent' ? (
        <Row gap={space.sm} style={{ marginTop: space.sm, marginLeft: 20 + space.md }}>
          <Chip label="Weekly" active={rentFreq === 'week'} onPress={() => switchRent('week')} />
          <Chip label="Monthly" active={rentFreq === 'month'} onPress={() => switchRent('month')} />
        </Row>
      ) : null}
    </View>
  );

  // Switching weekly/monthly converts the number already typed, so the answer doesn't jump.
  const switchRent = (to: Freq) => {
    if (to === rentFreq) return;
    const n = Number(vals.rent) || 0;
    const converted = n ? Math.round(fromMonthly(monthly({ amount: n, freq: rentFreq }), to)) : 0;
    setRentFreq(to);
    setVals({ ...vals, rent: converted ? String(converted) : '' });
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Weekly budget" onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 180 }} keyboardShouldPersistTaps="handled">
        <Text style={type.caption}>One number for everything except rent and bills: food, travel, eating out, going out and shopping.</Text>
        <Segmented options={['Pick a number', 'Work it out'] as Mode[]} value={mode} onChange={setMode} style={{ marginTop: space.lg }} />

        {mode === 'Pick a number' ? (
          <View style={{ alignItems: 'center', marginTop: space.xl }}>
            <Row gap={4} style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 40, fontWeight: '700', color: colors.textMuted }}>£</Text>
              <TextInput
                value={weekly}
                onChangeText={(t) => setWeekly(t.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={colors.textFaint}
                accessibilityLabel="Weekly budget in pounds"
                style={[{ fontSize: 52, fontWeight: '700', color: colors.text, width: Math.min(200, Math.max(1, weekly.length) * 31 + 8), letterSpacing: -1.5, outlineStyle: 'none' } as object]}
              />
              <Text style={[type.body, { color: colors.textMuted }]}>a week</Text>
            </Row>
            <Row gap={space.sm} style={{ marginTop: space.lg }}>
              {QUICK.map((q) => (
                <Chip key={q} label={`£${q}`} active={typed === q} onPress={() => setWeekly(String(q))} />
              ))}
            </Row>
            <Text style={[type.caption, { textAlign: 'center', marginTop: space.xl }]}>Not sure? Tap “Work it out” and put in what comes in and your rent. We’ll do the maths.</Text>
          </View>
        ) : (
          <>
            <Text style={[type.micro, { marginTop: space.xl }]}>Coming in</Text>
            {f.filter((x) => x.kind === 'income').map(row)}
            <Text style={[type.micro, { marginTop: space.xl }]}>Rent and bills</Text>
            {f.filter((x) => x.kind === 'cost').map(row)}
            <Text style={[type.caption, { marginTop: space.md }]}>Leave out food and travel. They come out of your weekly budget as you spend.</Text>
          </>
        )}
      </ScrollView>

      {/* Live answer */}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          padding: space.xl,
          paddingBottom: Math.max(insets.bottom, space.lg),
          backgroundColor: colors.bg,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        {mode === 'Work it out' ? (
          <Card tone={b.left < 0 && hasIncome ? 'default' : 'blue'} style={{ padding: space.lg, marginBottom: space.md }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={type.bodyStrong}>{b.left < 0 && hasIncome ? 'Short each month' : 'You can spend'}</Text>
              <Text style={[type.heading, { color: b.left < 0 && hasIncome ? colors.danger : colors.blue }]}>
                {hasIncome ? (b.left < 0 ? gbp(-b.left) : `${gbp(b.leftWeekly)} a week`) : '—'}
              </Text>
            </Row>
          </Card>
        ) : null}
        <Button label="Save budget" disabled={!ready} onPress={save} />
      </View>
    </KeyboardAvoidingView>
  );
}
