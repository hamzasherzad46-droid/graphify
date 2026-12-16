import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Input, Row, SheetHeader } from '@/components/ui';
import { actions, useApp } from '@/store';
import { reminderDue } from '@/lib/today';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { addDays, DAY_SHORT, daysUntil, fmtTime, weekday } from '@/lib/date';

const TIMES = ['09:00', '12:00', '15:00', '18:00', '21:00'];

/** Add or edit a reminder: what, which day (or none), and optionally a time. */
export default function ReminderSheet() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = id ? (s.reminders || []).find((r) => r.id === id) : undefined;
  const [text, setText] = useState(editing?.text || '');
  // Days from today; null means no date.
  const [day, setDay] = useState<number | null>(editing ? (editing.due ? Math.max(0, daysUntil(editing.due)) : null) : 0);
  const [time, setTime] = useState<string | null>(editing?.timed && editing.due ? fmtTime(editing.due) : null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const now = new Date();
  const days = Array.from({ length: 7 }, (_, i) => ({ n: i, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAY_SHORT[weekday(addDays(now, i))] }));
  // A time that has already gone today isn't offered for today.
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const times = TIMES.filter((t) => day !== 0 || Number(t.slice(0, 2)) * 60 > nowMin);
  const custom = time && !TIMES.includes(time) ? time : null;

  const save = () => {
    const t = text.trim();
    if (!t) return;
    const due = day === null ? undefined : reminderDue(day, time || undefined);
    if (editing) {
      actions.updateReminder(editing.id, { text: t, due, timed: !!(due && time) });
      showToast({ title: 'Reminder updated', quiet: true });
    } else {
      actions.addReminder(t, due, !!(due && time));
      showToast({ title: 'Reminder added', body: day === null ? 'It’ll stay on Today until you tick it off.' : `For ${day === 0 ? 'today' : day === 1 ? 'tomorrow' : days[day].label}${time ? ` at ${time}` : ''}.` });
    }
    close();
  };
  const remove = () => {
    if (!editing) return;
    const r = editing;
    actions.removeReminder(r.id);
    showToast({ title: 'Reminder deleted', icon: 'trash-outline', quiet: true, action: { label: 'Undo', onPress: () => actions.restoreReminder(r) } });
    close();
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={editing ? 'Edit reminder' : 'New reminder'} onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        <Input
          label="Remind me to"
          placeholder="e.g. Hand in library books"
          value={text}
          onChangeText={setText}
          autoFocus={!editing}
          maxLength={140}
          returnKeyType="done"
          onSubmitEditing={save}
        />

        <Text style={[type.micro, { marginBottom: 8 }]}>Day</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {days.map((d) => (
            <Chip key={d.n} label={d.label} active={day === d.n} onPress={() => setDay(d.n)} />
          ))}
          <Chip label="No date" active={day === null} onPress={() => (setDay(null), setTime(null))} />
        </ScrollView>

        {day !== null && (
          <>
            <Text style={[type.micro, { marginTop: space.xl, marginBottom: 8 }]}>Time</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
              <Chip label="Any time" active={!time} onPress={() => setTime(null)} />
              {custom ? <Chip label={custom} active onPress={() => setTime(custom)} /> : null}
              {times.map((t) => (
                <Chip key={t} label={t} active={time === t} onPress={() => setTime(t)} />
              ))}
            </ScrollView>
          </>
        )}

        <Text style={[type.caption, { marginTop: space.xl }]}>Reminders show on your Today screen, with anything overdue at the top.</Text>

        <Button label={editing ? 'Save' : 'Add reminder'} icon="checkmark" disabled={!text.trim()} onPress={save} style={{ marginTop: space.xl }} />
        {editing ? (
          <Row style={{ justifyContent: 'center', marginTop: space.md }}>
            <Button label="Delete reminder" icon="trash-outline" variant="danger" small onPress={remove} />
          </Row>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
