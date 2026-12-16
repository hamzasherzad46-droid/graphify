import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Input, Row, SheetHeader } from '@/components/ui';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { gbp, gbpp, savedTotal } from '@/lib/money';

type Mode = 'add' | 'out' | 'goal';
const GOAL_IDEAS = ['Summer trip', 'Emergency fund', 'New laptop', 'Next year’s deposit'];

/** Put a custom amount into savings, take some out, or set what you're saving for. */
export default function SaveSheet() {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: Mode }>();
  const mode: Mode = modeParam === 'out' || modeParam === 'goal' ? modeParam : 'add';
  const s = useApp();
  const m = s.money;
  const insets = useSafeAreaInsets();
  const saved = savedTotal(m);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));

  const [amount, setAmount] = useState(mode === 'goal' && m.goal ? String(m.goal.amount) : '');
  const [name, setName] = useState(m.goal?.name ?? '');
  const value = Math.round((Number(amount) || 0) * 100) / 100;
  const tooMuch = mode === 'out' && value > saved;

  const done = () => {
    if (mode === 'goal') {
      actions.setGoal({ name: name.trim() || 'My goal', amount: value });
      showToast({ title: 'Goal set', body: `${gbpp(value)} for ${name.trim() || 'your goal'}. ${gbpp(Math.max(0, value - saved))} to go.` });
    } else if (mode === 'out') {
      const e = actions.addSaving(-value);
      showToast({ title: `${gbpp(value)} taken out`, body: `${gbpp(saved - value)} left in savings.`, quiet: true, action: { label: 'Undo', onPress: () => actions.removeSaving(e.id) } }, 4000);
    } else {
      const e = actions.addSaving(value);
      showToast({ title: `${gbpp(value)} saved`, body: `${gbpp(saved + value)} in your savings.`, action: { label: 'Undo', onPress: () => actions.removeSaving(e.id) } }, 4000);
    }
    close();
  };

  const title = mode === 'goal' ? (m.goal ? 'Your goal' : 'Set a goal') : mode === 'out' ? 'Take money out' : 'Add to savings';
  const button = mode === 'goal' ? 'Save goal' : mode === 'out' ? `Take out ${value ? gbpp(value) : ''}`.trim() : `Save ${value ? gbpp(value) : ''}`.trim();

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={title} onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        {mode === 'goal' ? (
          <>
            <Input label="What are you saving for?" value={name} onChangeText={setName} placeholder="e.g. Summer trip" />
            <Row gap={space.sm} style={{ flexWrap: 'wrap', marginTop: space.md }}>
              {GOAL_IDEAS.map((g) => (
                <Chip key={g} label={g} active={name === g} onPress={() => setName(g)} />
              ))}
            </Row>
            <Text style={[type.micro, { marginTop: space.xl }]}>How much</Text>
          </>
        ) : (
          <Text style={type.caption}>
            {mode === 'out' ? `You have ${gbpp(saved)} saved. Taking some out is fine when you need it.` : 'Move the same amount into your savings account, so the number here matches.'}
          </Text>
        )}

        <View style={{ alignItems: 'center', marginTop: space.lg }}>
          <Row gap={4} style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 40, fontWeight: '700', color: colors.textMuted }}>£</Text>
            <TextInput
              value={amount}
              onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/(\.\d\d)\d+/, '$1'))}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.textFaint}
              autoFocus={mode !== 'goal'}
              accessibilityLabel="Amount in pounds"
              style={[{ fontSize: 52, fontWeight: '700', color: colors.text, width: Math.min(240, Math.max(1, amount.length) * 31 + 8), letterSpacing: -1.5, outlineStyle: 'none' } as object]}
            />
          </Row>
          {tooMuch ? <Text style={[type.caption, { color: colors.danger, marginTop: space.xs }]}>That’s more than you have saved</Text> : null}
          {mode === 'goal' && value > 0 ? (
            <Text style={[type.caption, { marginTop: space.xs, textAlign: 'center' }]}>
              {saved >= value ? 'You’ve already got this much saved!' : `£10 a week gets you there in ${Math.ceil((value - saved) / 10)} weeks. £20 a week in ${Math.ceil((value - saved) / 20)}.`}
            </Text>
          ) : null}
        </View>

        <Button label={button} disabled={!value || tooMuch} style={{ marginTop: space.xl }} onPress={done} />
        {mode === 'goal' && m.goal ? (
          <Button
            label="Remove goal"
            variant="ghost"
            style={{ marginTop: space.sm }}
            onPress={() => {
              actions.setGoal(undefined);
              close();
            }}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
