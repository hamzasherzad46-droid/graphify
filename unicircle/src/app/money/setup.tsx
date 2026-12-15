import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Row, SheetHeader } from '@/components/ui';
import { MoneyInput } from '@/components/money';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { budget, COST_PRESETS, FREQ_LABEL, gbp, INCOME_PRESETS } from '@/lib/money';
import { uid } from '@/lib/id';
import type { Freq, MoneyLine } from '@/data/types';

type Field = { label: string; icon: string; freq: Freq; kind: 'income' | 'cost'; hint?: string };

const FIELDS: Field[] = [
  { ...INCOME_PRESETS[0], kind: 'income', hint: 'Maintenance loan, each payment' },
  { ...INCOME_PRESETS[1], kind: 'income' },
  { ...INCOME_PRESETS[2], kind: 'income' },
  { ...COST_PRESETS[0], kind: 'cost' },
  { ...COST_PRESETS[1], kind: 'cost' },
  { ...COST_PRESETS[2], kind: 'cost', hint: 'Energy, water, Wi-Fi. Skip if included in rent' },
  { ...COST_PRESETS[3], kind: 'cost' },
  { ...COST_PRESETS[4], kind: 'cost' },
];

/** A one-screen calculator: fill in what applies, see the answer update as you type. */
export default function MoneySetup() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const rentGuess = s.myFlatmate?.budgetMax;
  const [vals, setVals] = useState<Record<string, string>>(rentGuess ? { Rent: String(rentGuess) } : {});
  const [save, setSave] = useState('');

  const lines: MoneyLine[] = FIELDS.filter((f) => Number(vals[f.label]) > 0).map((f) => ({
    id: uid('ml'),
    kind: f.kind,
    label: f.label,
    icon: f.icon,
    freq: f.freq,
    amount: Number(vals[f.label]),
  }));
  const b = budget({ lines, saveMonthly: Number(save) || 0, spends: [] });
  const ready = lines.some((l) => l.kind === 'income');

  const done = () => {
    lines.forEach((l) => actions.setMoneyLine(l));
    actions.setSaving(Number(save) || 0);
    showToast({ title: 'Budget saved', body: b.leftWeekly >= 0 ? `${gbp(b.leftWeekly)} a week for eating and going out` : `You’re ${gbp(-b.leftWeekly)} a week short. Your Money tab shows where it goes.` });
    router.canGoBack() ? router.back() : router.replace('/money');
  };

  const field = (f: Field) => (
    <Row key={f.label} gap={space.md} style={{ paddingVertical: space.md }}>
      <Ionicons name={f.icon as never} size={20} color={f.kind === 'income' ? colors.success : colors.textMuted} />
      <View style={{ flex: 1 }}>
        <Text style={type.bodyStrong}>{f.label}</Text>
        <Text style={[type.caption, { fontSize: 12 }]} numberOfLines={2}>
          {f.hint ?? FREQ_LABEL[f.freq].replace('a ', 'per ')}
          {f.hint ? ` · per ${f.freq}` : ''}
        </Text>
      </View>
      <MoneyInput value={vals[f.label] ?? ''} onChange={(v) => setVals({ ...vals, [f.label]: v })} />
    </Row>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Your budget" onClose={() => (router.canGoBack() ? router.back() : router.replace('/money'))} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 160 }} keyboardShouldPersistTaps="handled">
        <Text style={type.caption}>Fill in what applies to you. Leave the rest blank, and you can add more later.</Text>

        <Text style={[type.micro, { marginTop: space.xl }]}>Coming in</Text>
        {FIELDS.filter((f) => f.kind === 'income').map(field)}

        <Text style={[type.micro, { marginTop: space.xl }]}>Costs</Text>
        {FIELDS.filter((f) => f.kind === 'cost').map(field)}

        <Text style={[type.micro, { marginTop: space.xl }]}>Saving</Text>
        <Row gap={space.md} style={{ paddingVertical: space.md }}>
          <Ionicons name="leaf-outline" size={20} color={colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={type.bodyStrong}>Put aside</Text>
            <Text style={[type.caption, { fontSize: 12 }]}>per month</Text>
          </View>
          <MoneyInput value={save} onChange={setSave} />
        </Row>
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
        <Card tone={b.left < 0 ? 'default' : 'blue'} style={{ padding: space.lg, marginBottom: space.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={type.bodyStrong}>{b.left < 0 ? 'Short each month' : 'Left for going out'}</Text>
            <Text style={[type.heading, { color: b.left < 0 ? colors.danger : colors.blue }]}>
              {ready ? (b.left < 0 ? gbp(-b.left) : `${gbp(b.leftWeekly)} a week`) : '—'}
            </Text>
          </Row>
        </Card>
        <Button label="Save budget" disabled={!ready} onPress={done} />
      </View>
    </KeyboardAvoidingView>
  );
}
