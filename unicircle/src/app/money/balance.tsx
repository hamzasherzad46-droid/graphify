import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Group, IconTile, ListItem, Row, SheetHeader } from '@/components/ui';
import { BigAmount, Note, toPounds } from '@/components/money';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { flowIcon, gbp, gbpp, onDay } from '@/lib/money';
import { balanceAsks, dayNo, guessGone, lastCheck, makeCheck, outSince, roundSafe, safePlan } from '@/lib/safe-spend';
import { relativeDay } from '@/lib/date';

/** Type what the bank says. We work out which bills have gone, and what was spent. */
export default function BalanceSheet() {
  const s = useApp();
  const m = s.money;
  const insets = useSafeAreaInsets();
  const now = new Date();
  const last = lastCheck(m);
  const { amount: given } = useLocalSearchParams<{ amount?: string }>();
  const [text, setText] = useState(given ?? '');
  const [minus, setMinus] = useState((last?.amount ?? 0) < 0);
  // Only what the student changed by hand. Everything else follows our best guess as they type.
  const [said, setSaid] = useState<Record<string, boolean>>({});
  const [food, setFood] = useState(0);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/money'));

  const typed = text !== '' && text !== '.';
  const amount = toPounds(text) * (minus ? -1 : 1);
  const asks = balanceAsks(m, now);
  const guess = typed ? guessGone(m, now, amount) : [];
  const gone = asks.map((o) => o.key).filter((k) => said[k] ?? guess.includes(k));
  const out = typed ? outSince(m, now, amount, gone) : 0;
  const foodLogged = last ? m.spends.filter((x) => x.category === 'Food shop' && x.at > last.at).reduce((a, x) => a + x.amount, 0) : 0;
  const unknown = Math.floor(out - foodLogged);
  const askFood = !!m.foodWeekly && unknown >= 5;
  const usual = m.foodWeekly && m.foodWeekly < unknown ? Math.round(m.foodWeekly) : 0;
  const foodNow = askFood && food <= unknown ? food : 0;
  const after = typed ? safePlan({ ...m, checks: [makeCheck(m, now, amount, gone, 'preview', foodNow), ...(m.checks || [])] }, now) : null;

  const save = () => {
    if (!typed) return;
    const before = m;
    actions.recordBalance(amount, gone, foodNow || undefined);
    showToast(
      {
        title: 'Balance updated',
        body: after?.ready ? (after.short ? `You’re ${gbp(Math.ceil(after.short.amount))} short.` : `${gbpp(roundSafe(after.left))} safe to spend today.`) : undefined,
        action: { label: 'Undo', onPress: () => actions.restoreMoney(before) },
      },
      4000,
    );
    close();
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Your balance" onClose={close} />
      <ScrollView contentContainerStyle={{ paddingTop: space.sm, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingHorizontal: space.xl }}>
          <Text style={[type.caption, { textAlign: 'center' }]}>What does your bank app say is available right now?</Text>
          <View style={{ marginTop: space.lg }}>
            <BigAmount value={text} onChange={setText} label="Balance in pounds" autoFocus={!given} minus={minus} />
          </View>
          <Row style={{ justifyContent: 'center', marginTop: space.md }}>
            <Chip label="I’m overdrawn" active={minus} onPress={() => setMinus((v) => !v)} />
          </Row>
        </View>

        {typed && asks.length ? (
          <View style={{ marginTop: space.xl }}>
            <Text style={[type.micro, { marginHorizontal: space.xl, marginBottom: space.sm }]}>Already in that balance?</Text>
            <Group>
              {asks.map((o) => {
                const isIn = o.flow.kind === 'in';
                const on = gone.includes(o.key);
                const when = o.day === dayNo(now) ? 'due today' : `due ${onDay(o.day)}`;
                return (
                  <ListItem
                    key={o.key}
                    title={`${o.flow.label} · ${gbpp(o.flow.amount)}`}
                    subtitle={`${when} · ${isIn ? (on ? 'it’s landed' : 'not landed yet') : on ? 'it’s gone out' : 'still to come out'}`}
                    left={<IconTile icon={flowIcon(o.flow) as never} color={isIn ? colors.success : colors.textMuted} bg={isIn ? colors.successSoft : colors.surfaceAlt} />}
                    right={<Switch value={on} onValueChange={(v) => setSaid({ ...said, [o.key]: v })} accessibilityLabel={`${o.flow.label} ${isIn ? 'has landed' : 'has gone out'}`} />}
                  />
                );
              })}
            </Group>
            <Text style={[type.caption, { marginHorizontal: space.xl, marginTop: space.sm }]}>We guessed from your number. Change it if we’re wrong.</Text>
          </View>
        ) : null}

        {askFood ? (
          <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
            <Text style={type.bodyStrong}>
              {gbp(Math.round(out))} spent since {relativeDay(last!.at) === 'Today' ? 'earlier today' : onDay(dayNo(new Date(last!.at)))}. Was any of it a food shop?
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md }}>
              <Chip label="No" active={!foodNow} onPress={() => setFood(0)} />
              {usual ? <Chip label={`About ${gbp(usual)}`} active={foodNow === usual} onPress={() => setFood(usual)} /> : null}
              <Chip label={`All of it, ${gbp(unknown)}`} active={foodNow === unknown} onPress={() => setFood(unknown)} />
            </View>
          </View>
        ) : null}
        {typed && last && out <= -1 ? (
          <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
            <Note icon="information-circle-outline">That’s {gbpp(-out)} more than we expected. If a bill hasn’t gone out yet, make sure it’s switched off above.</Note>
          </View>
        ) : null}

        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          {after?.ready ? (
            <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
              <Text style={type.bodyStrong}>Safe to spend today</Text>
              <Text style={[type.heading, { color: after.short ? colors.danger : colors.success }]}>{gbpp(roundSafe(after.left))}</Text>
            </Row>
          ) : null}
          <Button label="Save balance" disabled={!typed} onPress={save} />
          <View style={{ marginTop: space.lg }}>
            <Note icon="lock-closed-outline">Your balance stays on this phone. We’re not connected to your bank and never see your account.</Note>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
