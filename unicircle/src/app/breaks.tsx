import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Group, IconTile, ListItem, SheetHeader } from '@/components/ui';
import { DayPicker } from '@/components/money';
import { goBack } from '@/components/doc';
import { actions, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { addDays, fmtDate } from '@/lib/date';
import { plusDays, ymd } from '@/lib/classes';
import { likelyBreak } from '@/lib/smart';

const dateOf = (d: string) => new Date(`${d}T12:00:00`);

/** Holidays and reading weeks: weekly classes, and their reminders, stop until term starts again. */
export default function Breaks() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const now = new Date();
  const today = ymd(now);
  const [from, setFrom] = useState(today);
  const [back, setBack] = useState<string | null>(() => {
    const likely = likelyBreak(now);
    return likely && !(s.breaks || []).length ? ymd(likely.back) : null;
  });
  const [open, setOpen] = useState<'from' | 'back' | null>(null);
  const coming = (s.breaks || []).filter((b) => b.to >= today);
  const linked = s.sessions.some((c) => c.day === undefined);

  const save = () => {
    if (!back || back <= from) return;
    const before = s.breaks;
    actions.addBreak(from, ymd(plusDays(dateOf(back), -1)));
    showToast({ title: 'Classes paused', body: `Back on ${fmtDate(dateOf(back))}.`, icon: 'pause-circle-outline', action: { label: 'Undo', onPress: () => actions.restoreBreaks(before) } }, 4500);
    goBack();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Holidays" onClose={goBack} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + 48, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        {coming.length ? (
          <>
            <Text style={[type.heading, { marginBottom: space.md }]}>Classes are paused</Text>
            <Group style={{ marginHorizontal: 0, marginBottom: space.xl }}>
              {coming.map((b) => (
                <ListItem
                  key={b.id}
                  title={`${fmtDate(dateOf(b.from))} to ${fmtDate(dateOf(b.to))}`}
                  subtitle={`Back on ${fmtDate(addDays(dateOf(b.to), 1))}`}
                  left={<IconTile icon="pause-circle-outline" />}
                  right={
                    <Button
                      label="Remove"
                      small
                      variant="ghost"
                      onPress={() => {
                        const before = s.breaks;
                        actions.removeBreak(b.id);
                        showToast({ title: 'Classes are back on', quiet: true, action: { label: 'Undo', onPress: () => actions.restoreBreaks(before) } }, 4000);
                      }}
                    />
                  }
                />
              ))}
            </Group>
            <Text style={[type.heading, { marginBottom: space.sm }]}>Add another</Text>
          </>
        ) : null}
        <Text style={type.body}>Your weekly classes disappear, and their reminders stop, until you’re back. Deadlines, exams and your own reminders carry on.</Text>
        <Group style={{ marginHorizontal: 0, marginTop: space.lg }}>
          <ListItem title="Classes stop" subtitle={from === today ? 'Today' : fmtDate(dateOf(from))} left={<IconTile icon="pause-outline" />} onPress={() => setOpen(open === 'from' ? null : 'from')} />
          <ListItem title="Classes start again" subtitle={back ? fmtDate(dateOf(back)) : 'Pick the day'} left={<IconTile icon="play-outline" />} onPress={() => setOpen(open === 'back' ? null : 'back')} />
        </Group>
        {open || !back ? (
          <View style={{ marginTop: space.md }}>
            <DayPicker
              key={open ?? 'back'}
              value={open === 'from' ? from : back}
              min={open === 'from' ? plusDays(now, -30) : plusDays(dateOf(from), 1)}
              onChange={(d) => {
                if (open === 'from') {
                  setFrom(d);
                  if (back && back <= d) setBack(null);
                } else setBack(d);
                setOpen(null);
              }}
            />
          </View>
        ) : null}
        <Button label="Pause classes" style={{ marginTop: space.xl }} disabled={!back || back <= from} onPress={save} />
        {linked ? <Text style={[type.caption, { marginTop: space.md }]}>Classes from your university’s timetable link already have their own dates, so they aren’t affected.</Text> : null}
      </ScrollView>
    </View>
  );
}
