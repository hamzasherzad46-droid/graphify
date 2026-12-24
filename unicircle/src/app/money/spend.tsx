import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, chosen, Input, PressableScale, Row, SheetHeader } from '@/components/ui';
import { BigAmount, toPounds } from '@/components/money';
import { actions, getState, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';
import { isSameDay, relativeDay } from '@/lib/date';
import { gbpp } from '@/lib/money';
import { lastCheck, roundSafe, safePlan } from '@/lib/safe-spend';
import { usualSpends, type Usual } from '@/lib/spend-habits';
import type { Money, SpendCategory } from '@/data/types';

const QUICK = [3, 5, 10, 20];

/** Add (or change) something bought. Food shops come out of the food money; nothing else needs sorting. */
export default function AddSpending() {
  const { id, amount: given } = useLocalSearchParams<{ id?: string; amount?: string }>();
  const m = useApp().money;
  const insets = useSafeAreaInsets();
  const now = new Date();
  const existing = id ? m.spends.find((x) => x.id === id) : undefined;
  const [amount, setAmount] = useState(existing ? String(existing.amount) : (given ?? ''));
  const [food, setFood] = useState(existing?.category === 'Food shop');
  const [note, setNote] = useState(existing?.note ?? '');
  const [when, setWhen] = useState<'now' | 'before' | 'yesterday'>('now');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));

  const value = toPounds(amount);
  const last = lastCheck(m);
  const checkedToday = !!last && isSameDay(new Date(last.at), now);
  const at = existing?.at ?? (when === 'yesterday' ? new Date(now.getTime() - 86_400_000) : when === 'before' ? new Date(Date.parse(last!.at) - 1000) : now).toISOString();
  // Something that wasn't a food shop keeps the label it was given when there were more of them.
  const category: SpendCategory = food ? 'Food shop' : existing && existing.category !== 'Food shop' ? existing.category : 'Other';
  const others = existing ? m.spends.filter((x) => x.id !== existing.id) : m.spends;
  const after: Money = { ...m, spends: [{ id: 'preview', amount: value, category, at }, ...others] };
  const p = safePlan(after, now);
  const line = !p.ready
    ? null
    : p.short
      ? { bad: true, text: `That leaves you ${gbpp(Math.ceil(p.short.amount))} short for food and bills` }
      : p.over
        ? { bad: true, text: `${gbpp(p.over)} over today. ${p.tomorrow === null ? '' : `Tomorrow drops to ${gbpp(roundSafe(p.tomorrow))}.`}` }
        : { bad: false, text: `${food && value ? 'Comes out of your food money. ' : ''}${gbpp(roundSafe(p.left))} left today after this` };

  const save = () => {
    if (!value) return;
    const n = note.trim() || undefined;
    if (existing) {
      actions.updateSpend(existing.id, { amount: value, category, note: n });
      showToast({ title: 'Saved', body: line?.text, quiet: true, icon: 'checkmark-circle' }, 2500);
    } else {
      const sp = actions.logSpend({ amount: value, category, note: n, at });
      showToast({ title: `${gbpp(value)} added`, body: p.ready && !p.short && !p.over ? `${gbpp(roundSafe(p.left))} left today` : line?.text, action: { label: 'Undo', onPress: () => actions.removeSpend(sp.id) } }, 4000);
    }
    close();
  };
  const usuals = existing || given ? [] : usualSpends(m, now);
  const again = (u: Usual) => {
    const sp = actions.logSpend({ amount: u.amount, category: u.category, note: u.note });
    const q = safePlan(getState().money, new Date());
    showToast({ title: `${gbpp(u.amount)} added`, body: q.ready && !q.short && !q.over ? `${gbpp(roundSafe(q.left))} left today` : undefined, action: { label: 'Undo', onPress: () => actions.removeSpend(sp.id) } }, 4000);
    close();
  };
  const remove = () => {
    if (!existing) return;
    actions.removeSpend(existing.id);
    showToast({ title: 'Removed', icon: 'trash-outline', quiet: true, action: { label: 'Undo', onPress: () => actions.restoreSpend(existing) } }, 4000);
    close();
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={existing ? 'Edit spending' : 'I spent something'} onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        {usuals.length ? (
          <View style={{ marginBottom: space.lg }}>
            <Text style={[type.micro, { textAlign: 'center', marginBottom: space.sm }]}>The usual? One tap adds it</Text>
            <Row gap={space.sm} style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
              {usuals.map((u) => (
                <Chip key={u.key} icon="flash-outline" label={`${gbpp(u.amount)} ${u.note ?? 'food shop'}`} onPress={() => again(u)} />
              ))}
            </Row>
          </View>
        ) : null}
        <BigAmount value={amount} onChange={setAmount} label="Amount in pounds" autoFocus={!existing && !given} />
        {line ? <Text style={[type.caption, { textAlign: 'center', marginTop: space.xs, color: line.bad ? colors.danger : colors.textMuted }]}>{line.text}</Text> : null}
        {existing ? (
          <Text style={[type.caption, { textAlign: 'center', marginTop: space.xs }]}>{relativeDay(existing.at)}</Text>
        ) : (
          <Row gap={space.sm} style={{ marginTop: space.lg, justifyContent: 'center' }}>
            {QUICK.map((q) => (
              <Chip key={q} label={`£${q}`} active={value === q} onPress={() => setAmount(String(q))} />
            ))}
          </Row>
        )}

        <Row gap={space.md} style={{ marginTop: space.xl }}>
          {[
            { key: true, icon: 'basket-outline' as const, label: 'Food shop' },
            { key: false, icon: 'card-outline' as const, label: 'Anything else' },
          ].map((o) => {
            const on = food === o.key;
            return (
              <PressableScale
                key={o.label}
                onPress={() => setFood(o.key)}
                accessibilityRole="radio"
                {...chosen(on, 'radio')}
                accessibilityLabel={o.label}
                style={{ flex: 1, height: 76, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: on ? colors.navy : colors.surface, borderWidth: 1, borderColor: on ? colors.navy : colors.border }}
              >
                <Ionicons name={o.icon} size={22} color={on ? colors.white : colors.textMuted} />
                <Text style={{ fontSize: 15, fontWeight: '600', color: on ? colors.white : colors.text }}>{o.label}</Text>
              </PressableScale>
            );
          })}
        </Row>

        <Input value={note} onChangeText={setNote} placeholder="What was it? (optional)" maxLength={40} returnKeyType="done" onSubmitEditing={save} accessibilityLabel="What was it? Optional" style={{ marginTop: space.lg }} />

        {!existing && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md }}>
            <Chip label="Just now" active={when === 'now'} onPress={() => setWhen('now')} />
            {checkedToday ? <Chip label="Before I typed my balance" active={when === 'before'} onPress={() => setWhen('before')} /> : null}
            <Chip label="Yesterday" active={when === 'yesterday'} onPress={() => setWhen('yesterday')} />
          </View>
        )}

        <Button label={existing ? 'Save' : value ? `Add ${gbpp(value)}` : 'Add'} disabled={!value} style={{ marginTop: space.xl }} onPress={save} />
        {existing ? <Button label="Remove" variant="danger" icon="trash-outline" style={{ marginTop: space.sm }} onPress={remove} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
