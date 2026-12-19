import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Input, Row, SheetHeader } from '@/components/ui';
import { actions, useApp } from '@/store';
import { reminderDue } from '@/lib/today';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { addDays, DAY_NAMES, DAY_SHORT, daysUntil, fmtDate, fmtTime, weekday } from '@/lib/date';
import type { ReminderRepeat } from '@/data/types';

const TIMES = ['09:00', '12:00', '15:00', '18:00', '21:00'];

/** Add or edit a reminder: what, which day (or none), and optionally a time. */
export default function ReminderSheet() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const { id, date } = useLocalSearchParams<{ id?: string; date?: string }>();
  const editing = id ? (s.reminders || []).find((r) => r.id === id) : undefined;
  const [text, setText] = useState(editing?.text || '');
  // Days from today; null means no date.
  // A day picked on the calendar (YYYY-MM-DD) can be further ahead than the chips.
  const picked = !editing && date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Math.max(0, daysUntil(`${date}T12:00:00`)) : null;
  const [day, setDay] = useState<number | null>(editing ? (editing.due ? Math.max(0, daysUntil(editing.due)) : null) : (picked ?? 0));
  const [repeat, setRepeat] = useState<ReminderRepeat | undefined>(editing?.repeat);
  const [time, setTime] = useState<string | null>(editing?.timed && editing.due ? fmtTime(editing.due) : null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const now = new Date();
  const days = Array.from({ length: 7 }, (_, i) => ({ n: i, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAY_SHORT[weekday(addDays(now, i))] }));
  // A day further ahead (from the calendar, or a reminder being edited) gets its own chip.
  const farDay = day !== null && day >= 7 ? { n: day, label: fmtDate(addDays(now, day)) } : null;
  const dayLabel = (n: number) => (n < 7 ? days[n].label : fmtDate(addDays(now, n)));
  const weekly = day !== null ? `Every ${DAY_NAMES[weekday(addDays(now, day))]}` : 'Every week';
  // A time that has already gone today isn't offered for today.
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const times = TIMES.filter((t) => day !== 0 || Number(t.slice(0, 2)) * 60 > nowMin);
  const custom = time && !TIMES.includes(time) ? time : null;

  const save = () => {
    const t = text.trim();
    if (!t) return;
    const due = day === null ? undefined : reminderDue(day, time || undefined);
    const rep = due ? repeat : undefined;
    if (editing) {
      actions.updateReminder(editing.id, { text: t, due, timed: !!(due && time), repeat: rep });
      showToast({ title: 'Reminder updated', quiet: true });
    } else {
      actions.addReminder(t, due, !!(due && time), rep);
      const when = day === null ? '' : rep === 'daily' ? 'Every day' : rep === 'weekly' ? weekly : `For ${day === 0 ? 'today' : day === 1 ? 'tomorrow' : dayLabel(day)}`;
      showToast({ title: 'Reminder added', body: day === null ? 'It’ll stay on Today until you tick it off.' : `${when}${time ? ` at ${time}` : ''}.` });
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
          {farDay ? <Chip label={farDay.label} active onPress={() => setDay(farDay.n)} /> : null}
          <Chip label="No date" active={day === null} onPress={() => (setDay(null), setTime(null), setRepeat(undefined))} />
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

            <Text style={[type.micro, { marginTop: space.xl, marginBottom: 8 }]}>Repeat</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
              <Chip label="Never" active={!repeat} onPress={() => setRepeat(undefined)} />
              <Chip label="Every day" active={repeat === 'daily'} onPress={() => setRepeat('daily')} />
              <Chip label={weekly} active={repeat === 'weekly'} onPress={() => setRepeat('weekly')} />
            </ScrollView>
          </>
        )}

        <Text style={[type.caption, { marginTop: space.xl, lineHeight: 21 }]}>
          {repeat
            ? 'When you tick it off, it moves to the next one. It shows on your Today screen when it’s due.'
            : 'Reminders show on your Today screen, with anything overdue at the top.'}
        </Text>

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
