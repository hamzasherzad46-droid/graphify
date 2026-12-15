import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Input, Row, Segmented, SheetHeader } from '@/components/ui';
import { MoneyInput } from '@/components/money';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { COST_PRESETS, FREQS, gbp, INCOME_PRESETS, monthly } from '@/lib/money';
import { uid } from '@/lib/id';
import type { Freq } from '@/data/types';

const FREQ_OPTIONS = ['Week', 'Month', 'Term', 'Year'];

/** Edit one income or cost line, add a new one, or change the monthly saving. */
export default function MoneyEdit() {
  const { id, kind: kindParam } = useLocalSearchParams<{ id?: string; kind?: 'income' | 'cost' | 'saving' }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const existing = s.money.lines.find((l) => l.id === id);
  const kind = existing?.kind ?? kindParam ?? 'cost';
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));

  const [label, setLabel] = useState(existing?.label ?? '');
  const [icon, setIcon] = useState(existing?.icon ?? (kind === 'income' ? 'cash-outline' : 'pricetag-outline'));
  const [amount, setAmount] = useState(existing ? String(existing.amount) : kind === 'saving' ? String(s.money.saveMonthly || '') : '');
  const [freq, setFreq] = useState<Freq>(existing?.freq ?? 'month');

  if (kind === 'saving') {
    const v = Number(amount) || 0;
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title="Saving" onClose={close} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
          <Text style={type.caption}>How much do you want to put aside each month? It comes off before your going-out money.</Text>
          <Row style={{ justifyContent: 'space-between', marginTop: space.xl }}>
            <Text style={type.bodyStrong}>Per month</Text>
            <MoneyInput value={amount} onChange={setAmount} width={140} />
          </Row>
          <Row gap={space.sm} style={{ flexWrap: 'wrap', marginTop: space.lg }}>
            {[0, 25, 50, 100, 150].map((n) => (
              <Chip key={n} label={n ? `£${n}` : 'None'} active={v === n} onPress={() => setAmount(String(n))} />
            ))}
          </Row>
          {v > 0 && (
            <Text style={[type.body, { marginTop: space.xl }]}>
              That’s {gbp(v * 4)} a term and {gbp(v * 12)} by this time next year.
            </Text>
          )}
          <Button
            label="Save"
            style={{ marginTop: space.xxl }}
            onPress={() => {
              actions.setSaving(v);
              close();
            }}
          />
        </ScrollView>
      </View>
    );
  }

  const presets = kind === 'income' ? INCOME_PRESETS : COST_PRESETS;
  const taken = new Set(s.money.lines.map((l) => l.label));
  const value = Number(amount) || 0;
  const valid = label.trim().length > 0 && value > 0;

  const save = () => {
    if (!valid) return;
    actions.setMoneyLine({ id: existing?.id ?? uid('ml'), kind, label: label.trim(), icon, amount: value, freq });
    showToast({ title: existing ? 'Updated' : kind === 'income' ? 'Money added' : 'Cost added', body: `${label.trim()} · ${gbp(value)} a ${freq}` });
    close();
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={existing ? existing.label : kind === 'income' ? 'Add money coming in' : 'Add a cost'} onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        {!existing && presets.some((p) => !taken.has(p.label)) && (
          <>
            <Text style={[type.micro, { marginBottom: space.sm }]}>Suggestions</Text>
            <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.xl }}>
              {presets
                .filter((p) => !taken.has(p.label))
                .map((p) => (
                  <Chip
                    key={p.label}
                    label={p.label}
                    icon={p.icon as never}
                    active={label === p.label}
                    onPress={() => {
                      setLabel(p.label);
                      setIcon(p.icon);
                      setFreq(p.freq);
                    }}
                  />
                ))}
            </Row>
          </>
        )}
        <Input label="Name" value={label} onChangeText={setLabel} placeholder={kind === 'income' ? 'e.g. Tutoring' : 'e.g. Laundry'} />

        <Text style={[type.micro, { marginBottom: space.sm }]}>How much</Text>
        <Row style={{ justifyContent: 'space-between' }}>
          <MoneyInput value={amount} onChange={setAmount} width={160} />
          {value > 0 && freq !== 'month' && <Text style={type.caption}>≈ {gbp(monthly({ amount: value, freq }))} a month</Text>}
        </Row>
        <Text style={[type.micro, { marginTop: space.xl, marginBottom: space.sm }]}>How often</Text>
        <Segmented options={FREQ_OPTIONS} value={FREQ_OPTIONS[FREQS.indexOf(freq)]} onChange={(v) => setFreq(FREQS[FREQ_OPTIONS.indexOf(v)])} />
        {freq === 'term' && <Text style={[type.caption, { marginTop: space.sm }]}>Three payments a year, like a Student Finance loan.</Text>}

        <Button label={existing ? 'Save' : 'Add'} disabled={!valid} style={{ marginTop: space.xxl }} onPress={save} />
        {existing && (
          <Button
            label="Remove"
            variant="danger"
            style={{ marginTop: space.md }}
            onPress={() => {
              actions.removeMoneyLine(existing.id);
              close();
            }}
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
