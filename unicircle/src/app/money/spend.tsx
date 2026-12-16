import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, PressableScale, Row, SheetHeader } from '@/components/ui';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';
import { relativeDay, weekday } from '@/lib/date';
import { catOf, gbpp, SPEND_CATS, weekStats } from '@/lib/money';
import type { SpendCategory } from '@/data/types';

const QUICK = [3, 5, 10, 20];

/** Add (or edit) something you bought: the amount, then one tap on what it was. */
export default function AddSpending() {
  const { id, category: catParam } = useLocalSearchParams<{ id?: string; category?: SpendCategory }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const narrow = useWindowDimensions().width < 360;
  const existing = id ? s.money.spends.find((x) => x.id === id) : undefined;
  const lastCat = s.money.spends[0]?.category;
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [category, setCategory] = useState<SpendCategory>(existing?.category ?? catParam ?? lastCat ?? 'Food shop');
  const [note, setNote] = useState(existing?.note ?? '');
  const [yesterday, setYesterday] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));

  const w = weekStats(s.money);
  const value = Math.round((Number(amount) || 0) * 100) / 100;
  const before = w.left !== undefined ? w.left + (existing && w.list.some((x) => x.id === existing.id) ? existing.amount : 0) : undefined;
  // Something from yesterday on a Monday belongs to last week, so this week's money doesn't change.
  const thisWeek = !yesterday || weekday(new Date()) !== 0;
  const after = before !== undefined ? before - (thisWeek ? value : 0) : undefined;

  const save = () => {
    if (!value) return;
    const n = note.trim() || undefined;
    if (existing) {
      actions.updateSpend(existing.id, { amount: value, category, note: n });
      showToast({ title: 'Saved', quiet: true, icon: 'checkmark-circle' }, 2500);
    } else {
      const at = yesterday ? new Date(Date.now() - 86_400_000).toISOString() : undefined;
      const sp = actions.logSpend({ amount: value, category, note: n, at });
      showToast(
        {
          title: `${gbpp(value)} added`,
          body: after === undefined ? `${catOf(category).label}${yesterday ? ', yesterday' : ''}` : after >= 0 ? `${gbpp(after)} left this week` : `${gbpp(-after)} over this week. It starts fresh on Monday.`,
          action: { label: 'Undo', onPress: () => actions.removeSpend(sp.id) },
        },
        4000,
      );
    }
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
      <SheetHeader title={existing ? 'Edit spending' : 'Add spending'} onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        {/* Amount */}
        <View style={{ alignItems: 'center', marginTop: space.md }}>
          <Row gap={4} style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 40, fontWeight: '700', color: colors.textMuted }}>£</Text>
            <TextInput
              value={amount}
              onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/(\.\d\d)\d+/, '$1'))}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.textFaint}
              autoFocus={!existing}
              accessibilityLabel="Amount in pounds"
              style={[{ fontSize: 52, fontWeight: '700', color: colors.text, width: Math.min(240, Math.max(1, amount.length) * 31 + 8), textAlign: 'left', letterSpacing: -1.5, outlineStyle: 'none' } as object]}
            />
          </Row>
          <Text style={[type.caption, { marginTop: space.xs, color: after !== undefined && after < 0 ? colors.danger : colors.textMuted }]}>
            {after === undefined ? (existing ? relativeDay(existing.at) : 'Today') : after < 0 ? `That puts you ${gbpp(-after)} over this week` : `${gbpp(after)} left this week after this`}
          </Text>
          {!existing && (
            <Row gap={space.sm} style={{ marginTop: space.lg }}>
              {QUICK.map((q) => (
                <Chip key={q} label={`£${q}`} active={value === q} onPress={() => setAmount(String(q))} />
              ))}
            </Row>
          )}
        </View>

        {/* What on: one tap */}
        <Text style={[type.micro, { marginTop: space.xl, marginBottom: space.sm }]}>What on</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {SPEND_CATS.map((c) => {
            const on = category === c.key;
            return (
              <PressableScale
                key={c.key}
                onPress={() => setCategory(c.key)}
                style={{
                  flexGrow: 1,
                  flexBasis: '22%',
                  height: 72,
                  borderRadius: radius.md,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  backgroundColor: on ? colors.navy : colors.surface,
                  borderWidth: 1,
                  borderColor: on ? colors.navy : colors.border,
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={c.key}
              >
                <Ionicons name={c.icon as never} size={22} color={on ? colors.white : c.color} />
                <Text style={{ fontSize: narrow ? 11 : 12, fontWeight: '600', color: on ? colors.white : colors.text }} numberOfLines={1}>
                  {c.label}
                </Text>
              </PressableScale>
            );
          })}
        </View>

        <View style={{ marginTop: space.lg, height: 50, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md, justifyContent: 'center' }}>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="What was it? (optional)"
            placeholderTextColor={colors.textFaint}
            maxLength={40}
            returnKeyType="done"
            onSubmitEditing={save}
            accessibilityLabel="What was it? Optional"
            style={[type.body, { outlineStyle: 'none' } as object]}
          />
        </View>

        {!existing && (
          <Row gap={space.sm} style={{ marginTop: space.md }}>
            <Chip label="Today" active={!yesterday} onPress={() => setYesterday(false)} />
            <Chip label="Yesterday" active={yesterday} onPress={() => setYesterday(true)} />
          </Row>
        )}

        <Button label={existing ? 'Save' : value ? `Add ${gbpp(value)}` : 'Add'} disabled={!value} style={{ marginTop: space.xl }} onPress={save} />
        {existing ? <Button label="Remove" variant="danger" icon="trash-outline" style={{ marginTop: space.sm }} onPress={remove} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
