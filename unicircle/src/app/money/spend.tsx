import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Input, Row, SheetHeader } from '@/components/ui';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { budget, gbp, SPEND_CATEGORIES, SPEND_ICON, spentThisWeek } from '@/lib/money';
import type { SpendCategory } from '@/data/types';

/** Log a bit of fun spending against this week's going-out money. */
export default function LogSpend() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<SpendCategory>('Eating out');
  const [note, setNote] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));

  const b = budget(s.money);
  const spent = spentThisWeek(s.money.spends).reduce((a, x) => a + x.amount, 0);
  const left = Math.max(0, b.leftWeekly) - spent;
  const value = Number(amount) || 0;
  const after = left - value;

  const save = () => {
    if (!value) return;
    actions.logSpend({ amount: value, category, note: note.trim() || undefined });
    showToast({ title: `${gbp(value)} logged`, body: after >= 0 ? `${gbp(after)} left for going out this week` : `${gbp(-after)} over this week. Next week starts fresh on Monday.` });
    close();
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Log spending" onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', marginTop: space.lg }}>
          <Row gap={4} style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 40, fontWeight: '700', color: colors.textMuted }}>£</Text>
            <TextInput
              value={amount}
              onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.textFaint}
              autoFocus
              style={[{ fontSize: 52, fontWeight: '700', color: colors.ink, width: Math.min(240, Math.max(1, amount.length) * 31 + 8), textAlign: 'left', letterSpacing: -1.5, outlineStyle: 'none' } as object]}
            />
          </Row>
          <Text style={[type.caption, { marginTop: space.sm, color: after < 0 ? colors.danger : colors.textMuted }]}>
            {after < 0 ? `That puts you ${gbp(-after, true)} over this week` : `${gbp(after, true)} left this week after this`}
          </Text>
        </View>

        <Text style={[type.micro, { marginTop: space.xxl, marginBottom: space.sm }]}>What on</Text>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {SPEND_CATEGORIES.map((c) => (
            <Chip key={c} label={c} icon={SPEND_ICON[c] as never} active={category === c} onPress={() => setCategory(c)} />
          ))}
        </Row>

        <View style={{ marginTop: space.xl }}>
          <Input label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Pizza with the flat" />
        </View>
        <Button label="Log it" disabled={!value} style={{ marginTop: space.lg }} onPress={save} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
