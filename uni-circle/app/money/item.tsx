import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, ChoiceRow, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { toDay, type Direction, type MoneyItem, type Repeat } from '@/features/money/calculator';
import { deleteItem, SAVE_FAILED, saveItem, useMoney, useSaveMoney, useToday, type Change } from '@/features/money/api';
import { dateForTyping, dayText, forTyping, parseDate, parsePence, REPEAT_LABEL, typeDate } from '@/features/money/words';
import { spacing } from '@/theme/tokens';

/** Add or change one bill, loan or payday. */
export default function MoneyItemScreen() {
  const { id, direction } = useLocalSearchParams<{ id?: string; direction?: Direction }>();
  const { data: money, isPending } = useMoney();
  if (isPending) return <Loading />;
  const item = id ? money?.items.find((i) => i.id === id) : undefined;
  if (id && !item) return <Screen underHeader><AppText>This one has been deleted.</AppText></Screen>;
  return <ItemForm item={item} direction={item?.direction ?? (direction === 'in' ? 'in' : 'out')} />;
}

function ItemForm({ item, direction }: { item?: MoneyItem; direction: Direction }) {
  const today = useToday();
  const save = useSaveMoney();
  const out = direction === 'out';
  const [name, setName] = useState(item?.name ?? '');
  const [amount, setAmount] = useState(item ? forTyping(item.amount) : '');
  const [due, setDue] = useState(dateForTyping(item?.dueOn ?? null));
  const [repeats, setRepeats] = useState<Repeat>(item?.repeats ?? (out ? 'month' : 'once'));
  const [ends, setEnds] = useState(dateForTyping(item?.endsOn ?? null));
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dueOn = parseDate(due, today);
  const endsOn = repeats !== 'once' && ends ? parseDate(ends, today) : null;

  async function send(change: Change) {
    setError(null);
    try {
      await save.mutateAsync([change]);
      router.back();
    } catch {
      setError(SAVE_FAILED);
    }
  }

  function onSave() {
    const pence = parsePence(amount);
    if (!name.trim()) return setError('Give it a name.');
    if (!pence) return setError('Type how much, like 450.');
    if (!dueOn) return setError('Type the date like 15/01.');
    if (repeats !== 'once' && ends && !endsOn) return setError('Type the stop date like 30/06.');
    if (endsOn && endsOn < dueOn) return setError('The stop date is before the first date.');
    void send(saveItem({ direction, name: name.trim(), amount: pence, dueOn, repeats, endsOn }, item?.id));
  }

  return (
    <Screen scroll underHeader footer={<Button title="Save" onPress={onSave} loading={save.isPending} />}>
      <AppText variant="title">{item ? `Change ${item.name}` : out ? 'Add rent or a bill' : 'Add a loan or payday'}</AppText>
      <TextField label="What is it?" value={name} onChangeText={setName} placeholder={out ? 'Rent' : 'Student loan'} maxLength={40} />
      <TextField label="How much (£)" value={amount} onChangeText={setAmount} placeholder={out ? '480' : '1920'} keyboardType="decimal-pad" maxLength={9} />
      <View style={{ gap: spacing.xs }}>
        <TextField
          label={out ? 'Next date it leaves' : 'Exact date it lands'}
          value={due}
          onChangeText={(t) => setDue(typeDate(t))}
          placeholder="DD/MM"
          keyboardType="number-pad"
        />
        <DateEcho iso={dueOn} />
      </View>
      <View style={{ gap: spacing.sm }}>
        <AppText variant="label">How often</AppText>
        {(Object.keys(REPEAT_LABEL) as Repeat[]).map((r) => (
          <ChoiceRow key={r} title={REPEAT_LABEL[r]} selected={repeats === r} onPress={() => setRepeats(r)} />
        ))}
      </View>
      {repeats !== 'once' ? (
        <View style={{ gap: spacing.xs }}>
          <TextField label="Stops after (optional)" value={ends} onChangeText={(t) => setEnds(typeDate(t))} placeholder="DD/MM" keyboardType="number-pad" />
          <DateEcho iso={endsOn} />
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {item ? (
        <Button
          title={confirming ? `Tap again to delete ${item.name}` : 'Delete'}
          variant="danger"
          onPress={() => (confirming ? void send(deleteItem(item.id)) : setConfirming(true))}
          disabled={save.isPending}
        />
      ) : null}
    </Screen>
  );
}

/** Reads the typed date back with its weekday and year, so a slip is easy to spot. */
function DateEcho({ iso }: { iso: string | null }) {
  return iso ? <AppText variant="caption" muted>{`${dayText(toDay(iso))} ${iso.slice(0, 4)}`}</AppText> : null;
}
