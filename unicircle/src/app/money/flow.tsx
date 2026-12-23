import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Input, Row, SheetHeader } from '@/components/ui';
import { BigAmount, DayPicker, toPounds } from '@/components/money';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { EVERY_LABEL, FLOW_KINDS, gbpp, nextInstalment, onDay, paysMonthly } from '@/lib/money';
import { dayNo, dayNoOf, nextOf, ymdOf } from '@/lib/safe-spend';
import type { FlowEvery, MoneyFlow, MoneyLine } from '@/data/types';

const EVERY: FlowEvery[] = ['once', 'week', '2weeks', '4weeks', 'month', '3months', 'year'];

/** What the old weekly budget already knew, so it doesn't have to be typed again. */
const OLD: Record<string, string> = { 'Student loan': 'Student Finance', Wages: 'Part-time job', Family: 'Family & other', Rent: 'Rent' };
function fromOld(lines: MoneyLine[], label: string): { amount: string; every?: FlowEvery } {
  const l = lines.find((x) => x.label === OLD[label]);
  if (!l) return { amount: '' };
  return { amount: String(l.amount), every: ({ week: 'week', month: 'month', term: 'once', year: 'year' } as const)[l.freq] };
}

/** One bit of dated money: a loan, wages, rent or a bill. How much, when, and how often. */
export default function FlowSheet() {
  const q = useLocalSearchParams<{ id?: string; kind?: string; label?: string; amount?: string; date?: string }>();
  const s = useApp();
  const m = s.money;
  const insets = useSafeAreaInsets();
  const now = new Date();
  const editing = q.id ? (m.flows || []).find((f) => f.id === q.id) : undefined;
  const kind: MoneyFlow['kind'] = editing?.kind ?? (q.kind === 'in' ? 'in' : 'out');
  const preset = FLOW_KINDS[kind].find((k) => k.label === (editing?.label ?? q.label));
  const old = fromOld(m.lines, q.label ?? '');
  // The next loan is usually the same as the last one.
  const before = [...(m.flows || [])].reverse().find((f) => f.kind === kind && f.label === q.label);
  const was = editing ? nextOf(editing, now) : null;

  const [name, setName] = useState(editing?.label ?? q.label ?? '');
  const [amount, setAmount] = useState(editing ? String(editing.amount) : (q.amount ?? (before ? String(before.amount) : old.amount)));
  const [date, setDate] = useState<string | null>(editing ? (was !== null ? ymdOf(was) : editing.date) : (q.date ?? null));
  const [every, setEvery] = useState<FlowEvery>(editing?.every ?? old.every ?? preset?.every ?? 'month');
  const [sure, setSure] = useState(!editing?.maybe);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));

  const value = toPounds(amount);
  const ready = value > 0 && !!date && !!name.trim();
  const loanGuess = kind === 'in' && name === 'Student loan' && !paysMonthly(m.home) ? ymdOf(dayNo(nextInstalment(now))) : null;

  const save = () => {
    if (!ready) return;
    // The first date stays put unless the day or the repeat changed, so the 31st stays the 31st.
    const same = editing && was !== null && date === ymdOf(was) && every === editing.every;
    actions.saveFlow({ id: editing?.id, kind, label: name.trim(), amount: value, date: same ? editing.date : date!, every, ...(kind === 'in' && !sure ? { maybe: true } : null) });
    showToast({ title: editing ? 'Saved' : `${name.trim()} added`, body: `${gbpp(value)}, ${every === 'once' ? '' : `${EVERY_LABEL[every].toLowerCase()} from `}${onDay(dayNoOf(date!))}`, quiet: true, icon: 'checkmark-circle' }, 2500);
    close();
  };
  const remove = () => {
    if (!editing) return;
    const before = m;
    actions.removeFlow(editing.id);
    showToast({ title: `${editing.label} removed`, icon: 'trash-outline', quiet: true, action: { label: 'Undo', onPress: () => actions.restoreMoney(before) } }, 4000);
    close();
  };

  const title = editing ? editing.label : preset ? preset.label : kind === 'in' ? 'Money coming in' : 'Money going out';
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={title} onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        {preset ? null : <Input label="What is it?" value={name} onChangeText={setName} placeholder={kind === 'in' ? 'e.g. Birthday money' : 'e.g. Car insurance'} maxLength={30} autoFocus={!editing} />}

        <View style={{ marginTop: space.sm }}>
          <BigAmount value={amount} onChange={setAmount} label="Amount in pounds" autoFocus={!!preset && !editing && !amount} />
          {kind === 'in' && every !== 'once' ? <Text style={[type.caption, { textAlign: 'center', marginTop: space.xs }]}>If it changes, put the least it could be.</Text> : null}
        </View>

        <Text style={[type.micro, { marginTop: space.xl, marginBottom: space.sm }]}>How often</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {EVERY.map((e) => (
            <Chip key={e} label={EVERY_LABEL[e]} active={every === e} onPress={() => setEvery(e)} />
          ))}
        </View>

        <Row style={{ marginTop: space.xl, marginBottom: space.sm, justifyContent: 'space-between' }}>
          <Text style={type.micro}>{every === 'once' ? 'Which day' : 'Next date'}</Text>
          {date ? <Text style={[type.caption, { color: colors.text, fontWeight: '700' }]}>{onDay(dayNoOf(date))}</Text> : null}
        </Row>
        {loanGuess && !editing && !date ? (
          <Row style={{ marginBottom: space.md }}>
            <Chip icon="calendar-outline" label={`Usually around ${onDay(dayNoOf(loanGuess))}`} onPress={() => setDate(loanGuess)} />
          </Row>
        ) : null}
        <DayPicker key={date ? date.slice(0, 7) : 'none'} value={date} onChange={setDate} min={now} />
        {loanGuess ? <Text style={[type.caption, { marginTop: space.sm }]}>Your exact date is in your Student Finance account.</Text> : null}

        {kind === 'in' ? (
          <Row gap={space.md} style={{ marginTop: space.xl }}>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>It’s definitely coming</Text>
              <Text style={type.caption}>{sure ? 'Turn this off if it might not.' : 'We’ll show it, but not count it until it lands.'}</Text>
            </View>
            <Switch value={sure} onValueChange={setSure} accessibilityLabel="It’s definitely coming" />
          </Row>
        ) : null}

        <Button label={editing ? 'Save' : 'Add'} disabled={!ready} style={{ marginTop: space.xl }} onPress={save} />
        {editing ? <Button label="Remove" variant="danger" icon="trash-outline" style={{ marginTop: space.sm }} onPress={remove} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
