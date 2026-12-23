import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Card, ChoiceRow, ErrorText, TextField } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { unsureItems, toDay, type Money, type Plan } from './calculator';
import {
  confirmItem, logSpend, removeLog, SAVE_FAILED, setBalance, setKeptBack, useSaveMoney, type Change,
} from './api';
import { dateForTyping, dayText, forTyping, gbp, parseDate, parsePence, typeDate, verdict } from './words';

/** Shared by every form here: save, clear the error, or show why it didn't work. */
function useSaver() {
  const save = useSaveMoney();
  const [error, setError] = useState<string | null>(null);
  async function run(changes: Change[]): Promise<boolean> {
    setError(null);
    try {
      await save.mutateAsync(changes);
      return true;
    } catch {
      setError(SAVE_FAILED);
      return false;
    }
  }
  return { run, error, setError, busy: save.isPending };
}

/** Type what the bank says now. If it's dropped since earlier today, ask where the money went. */
export function BalanceForm({ money, today, plan }: { money: Money; today: number; plan: Plan | null }) {
  const [text, setText] = useState(plan ? forTyping(plan.inBank) : '');
  const [overdrawn, setOverdrawn] = useState((plan?.inBank ?? 0) < 0);
  const [dropped, setDropped] = useState<number | null>(null);
  const { run, error, setError, busy } = useSaver();

  const typed = () => {
    const p = parsePence(text);
    return p === null ? null : overdrawn ? -p : p;
  };
  const logged = plan ? plan.spent + plan.shopped : 0;

  async function onUpdate() {
    const amount = typed();
    if (amount === null) return setError('Type the balance as a number, like 412.60.');
    if (plan && amount < plan.inBank) {
      setError(null);
      return setDropped(plan.inBank - amount);
    }
    await run([setBalance(amount, today, logged)]);
  }

  async function onWhere(where: 'spend' | 'food' | 'other') {
    const amount = typed();
    if (dropped === null || amount === null) return;
    // For a bill: save the lower balance first. If the second step fails, the number is too low, not too high.
    const changes = where === 'other'
      ? [setBalance(amount, today, logged),
          ...unsureItems(money, today).filter((u) => u.item.direction === 'out').map((u) => confirmItem(u.item.id, u.day, true))]
      : [logSpend(where, dropped, today)];
    if (await run(changes)) setDropped(null);
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <TextField
        label="Bank balance (£)"
        value={text}
        onChangeText={(t) => { setText(t); setDropped(null); setError(null); }}
        placeholder="0.00"
        keyboardType="decimal-pad"
        maxLength={12}
      />
      <ChoiceRow title="I’m overdrawn by this much" selected={overdrawn} onPress={() => { setOverdrawn(!overdrawn); setDropped(null); }} />
      <ErrorText>{error}</ErrorText>
      {dropped === null ? (
        <Button title={plan ? 'Update balance' : 'Show my number'} variant={plan ? 'secondary' : 'primary'} onPress={onUpdate} loading={busy} />
      ) : (
        <Card>
          <AppText variant="label">{`That’s ${gbp(dropped)} less than before. Where did it go?`}</AppText>
          <Button title="I spent it" variant="secondary" onPress={() => onWhere('spend')} disabled={busy} />
          <Button title="A food shop" variant="secondary" onPress={() => onWhere('food')} disabled={busy} />
          <Button title="A bill, or I mistyped before" variant="secondary" onPress={() => onWhere('other')} disabled={busy} />
        </Card>
      )}
    </View>
  );
}

/** "Rent was due today. Had it left when you checked?" */
export function UnsureQuestions({ money, today }: { money: Money; today: number }) {
  const { run, error, busy } = useSaver();
  const list = unsureItems(money, today);
  if (!list.length) return null;
  return (
    <Card>
      {list.map((u) => (
        <View key={u.key} style={{ gap: spacing.sm }}>
          <AppText>
            {`${u.item.name} (${gbp(u.item.amount)}) was due ${u.day === today ? 'today' : dayText(u.day)}. ${u.item.direction === 'out' ? 'Had it left' : 'Had it landed'} when you checked that balance?`}
          </AppText>
          <ChoiceRow title="Yes" selected={u.counted} onPress={() => { if (!busy) void run([confirmItem(u.item.id, u.day, true)]); }} />
          <ChoiceRow title="Not yet" selected={!u.counted} onPress={() => { if (!busy) void run([confirmItem(u.item.id, u.day, false)]); }} />
        </View>
      ))}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

/** "Thinking of spending": see what it does before you spend it, then log it. */
export function SpendForm({ money, plan }: { money: Money; plan: Plan }) {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const { run, error, setError, busy } = useSaver();
  const amount = parsePence(text);
  const answer = amount ? verdict(plan, amount) : null;
  const todays = money.log.filter((l) => toDay(l.spentOn) === plan.today);

  async function onLog(kind: 'spend' | 'food') {
    if (!amount) return setError('Type an amount first, like 4.50.');
    if (await run([logSpend(kind, amount, plan.today)])) setText('');
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <TextField
        label="Thinking of spending (£)"
        value={text}
        onChangeText={(t) => { setText(t); setError(null); }}
        placeholder="0.00"
        keyboardType="decimal-pad"
        maxLength={12}
      />
      {answer ? (
        <View accessibilityLiveRegion="polite">
          <AppText variant="label" color={answer.bad ? colors.danger : undefined}>{answer.title}</AppText>
          <AppText>{answer.detail}</AppText>
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}><Button title="I spent it" onPress={() => onLog('spend')} disabled={busy} /></View>
        <View style={{ flex: 1 }}><Button title="Food shop" variant="secondary" onPress={() => onLog('food')} disabled={busy} /></View>
      </View>
      {todays.map((l) => (
        <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText>{`${gbp(l.amount)} ${l.kind === 'food' ? 'food shop' : 'spent'} today`}</AppText>
          <Button title="Remove" variant="secondary" onPress={() => run([removeLog(l.id)])} disabled={busy} />
        </View>
      ))}
    </View>
  );
}

/** Food each week, a cushion, and when term starts. */
export function KeptBackForm({ money, today }: { money: Money; today: number }) {
  const start = {
    food: money.foodWeekly ? forTyping(money.foodWeekly) : '',
    cushion: money.cushion ? forTyping(money.cushion) : '',
    term: dateForTyping(money.termStartsOn),
  };
  const [food, setFood] = useState(start.food);
  const [cushion, setCushion] = useState(start.cushion);
  const [term, setTerm] = useState(start.term);
  const { run, error, setError, busy } = useSaver();
  const changed = food !== start.food || cushion !== start.cushion || term !== start.term;
  const termIso = term ? parseDate(term, today, 'nearest') : null;

  async function onSave() {
    const foodWeekly = food.trim() ? parsePence(food) : 0;
    const kept = cushion.trim() ? parsePence(cushion) : 0;
    if (foodWeekly === null) return setError('Type the food money as a number, like 35.');
    if (kept === null) return setError('Type the cushion as a number, like 50.');
    if (term && !termIso) return setError('Type the date like 18/01.');
    if (await run([setKeptBack({ foodWeekly, cushion: kept, termStartsOn: termIso })])) {
      setFood(foodWeekly ? forTyping(foodWeekly) : '');
      setCushion(kept ? forTyping(kept) : '');
      setTerm(dateForTyping(termIso));
    }
  }

  return (
    <View style={{ gap: spacing.md, marginTop: spacing.md }}>
      <AppText variant="heading">Kept back</AppText>
      <TextField label="Food each week (£)" value={food} onChangeText={setFood} placeholder="35" keyboardType="decimal-pad" maxLength={9} />
      <TextField label="Cushion you never touch (£)" value={cushion} onChangeText={setCushion} placeholder="Optional" keyboardType="decimal-pad" maxLength={9} />
      <View style={{ gap: spacing.xs }}>
        <TextField label="First day of term" value={term} onChangeText={(t) => setTerm(typeDate(t))} placeholder="DD/MM" keyboardType="number-pad" />
        <AppText variant="caption" muted>
          {termIso ? `${dayText(toDay(termIso))}. Week 10 means week 10 of term.` : 'Optional. Without it, week 1 starts today.'}
        </AppText>
      </View>
      <ErrorText>{error}</ErrorText>
      {changed ? <Button title="Save" onPress={onSave} loading={busy} /> : null}
    </View>
  );
}
