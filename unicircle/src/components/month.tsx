/**
 * The Plan tab's calendar: a month of days with a dot for each kind of thing on it (classes,
 * deadlines, exams, reminders), and the chosen day's list underneath.
 */
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Ionicons } from '@expo/vector-icons';
import { Button, Chip, FadeIn, Group, IconButton, IconTile, ListItem, PressableScale, Row } from '@/components/ui';
import { useApp } from '@/store';
import { agendaOn, marksOn, type AgendaKind } from '@/lib/agenda';
import { useNow } from '@/lib/useNow';
import { colors, space, type } from '@/lib/theme';
import { addDays, DAY_NAMES, DAY_SHORT, isSameDay, startOfDay, startOfWeek, weekday } from '@/lib/date';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KINDS: AgendaKind[] = ['class', 'deadline', 'exam', 'reminder'];
const LABEL: Record<AgendaKind, [string, string]> = { class: ['Class', 'classes'], deadline: ['Deadline', 'deadlines'], exam: ['Exam', 'exams'], reminder: ['Reminder', 'reminders'] };
const ICON: Record<AgendaKind, React.ComponentProps<typeof Ionicons>['name']> = { class: 'school-outline', deadline: 'document-text-outline', exam: 'ribbon-outline', reminder: 'alarm-outline' };

const tint = (k: AgendaKind) => ({ class: colors.blue, deadline: colors.warning, exam: colors.danger, reminder: colors.success })[k];
const soft = (k: AgendaKind) => ({ class: colors.blueSoft, deadline: colors.warningSoft, exam: colors.dangerSoft, reminder: colors.successSoft })[k];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function MonthCalendar() {
  const s = useApp();
  const now = useNow();
  const today = startOfDay(now);
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [picked, setPicked] = useState(today);

  // Whole weeks, Monday first, covering the month.
  const days = useMemo(() => {
    const first = startOfWeek(month);
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    const n = Math.round((startOfWeek(last).getTime() - first.getTime()) / 86_400_000) + 7;
    return Array.from({ length: n }, (_, i) => addDays(first, i));
  }, [month]);
  const marks = useMemo(() => days.map((d) => marksOn(s, d)), [days, s]);
  const items = agendaOn(s, picked);

  const thisMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
  const go = (by: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + by, 1));
  const goToday = () => {
    setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setPicked(today);
  };
  const choose = (d: Date) => {
    setPicked(d);
    if (d.getMonth() !== month.getMonth()) setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  };
  const pickedName = isSameDay(picked, today) ? 'Today' : isSameDay(picked, addDays(today, 1)) ? 'Tomorrow' : DAY_NAMES[weekday(picked)];

  return (
    <FadeIn>
      <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={type.heading} accessibilityRole="header">
            {MONTHS[month.getMonth()]} {month.getFullYear()}
          </Text>
          <Row gap={space.sm}>
            {!thisMonth ? <Chip label="Today" onPress={goToday} /> : null}
            <IconButton icon="chevron-back" label="Previous month" size={40} onPress={() => go(-1)} />
            <IconButton icon="chevron-forward" label="Next month" size={40} onPress={() => go(1)} />
          </Row>
        </Row>

        <View style={{ flexDirection: 'row', marginTop: space.lg }}>
          {DAY_SHORT.map((d) => (
            <Text key={d} style={[type.micro, { flex: 1, textAlign: 'center', fontSize: 11, letterSpacing: 0.3 }]} importantForAccessibility="no">
              {d}
            </Text>
          ))}
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: space.sm }}>
          {days.map((d, i) => {
            const inMonth = d.getMonth() === month.getMonth();
            const isToday = isSameDay(d, today);
            const isPicked = isSameDay(d, picked);
            const on = KINDS.filter((k) => marks[i][k]);
            const label = `${DAY_NAMES[weekday(d)]} ${d.getDate()} ${MONTHS[d.getMonth()]}${isToday ? ', today' : ''}${on.length ? `: ${on.map((k) => LABEL[k][1]).join(', ')}` : ''}`;
            return (
              <PressableScale
                key={d.toISOString()}
                onPress={() => choose(d)}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: isPicked }}
                style={{ width: `${100 / 7}%`, height: 52, alignItems: 'center', paddingTop: 4, opacity: inMonth ? 1 : 0.4 }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isPicked ? colors.navy : 'transparent',
                    borderWidth: isToday && !isPicked ? 1.5 : 0,
                    borderColor: colors.blue,
                  }}
                >
                  <Text style={{ fontSize: 15, fontWeight: isToday || isPicked ? '700' : '500', color: isPicked ? colors.white : isToday ? colors.blue : colors.text }}>{d.getDate()}</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 3, marginTop: 4, height: 5 }}>
                  {on.map((k) => (
                    <View key={k} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: tint(k) }} />
                  ))}
                </View>
              </PressableScale>
            );
          })}
        </View>

        {/* The key to the dots. Each day already says what's on it to a screen reader. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.sm }} importantForAccessibility="no-hide-descendants" aria-hidden>
          {KINDS.map((k) => (
            <Row key={k} gap={6}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tint(k) }} />
              <Text style={[type.caption, { fontSize: 13 }]}>{LABEL[k][0]}</Text>
            </Row>
          ))}
        </View>
      </View>

      <View style={{ marginTop: space.xxl }}>
        <Row style={{ paddingHorizontal: space.xl, marginBottom: space.md, justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Text style={type.heading} accessibilityRole="header">
              {pickedName}
            </Text>
            <Text style={[type.caption, { marginTop: 2 }]}>
              {pickedName === DAY_NAMES[weekday(picked)] ? '' : `${DAY_NAMES[weekday(picked)]} `}
              {picked.getDate()} {MONTHS[picked.getMonth()]}
            </Text>
          </View>
        </Row>
        {items.length ? (
          <Group>
            {items.map((it) => (
              <ListItem
                key={it.key}
                title={it.title}
                subtitle={it.sub}
                done={it.done}
                left={<IconTile icon={ICON[it.kind]} color={tint(it.kind)} bg={soft(it.kind)} />}
                onPress={() => router.push(it.url as never)}
                accessibilityLabel={`${LABEL[it.kind][0]}: ${it.title}, ${it.sub}${it.done ? ', done' : ''}`}
              />
            ))}
          </Group>
        ) : (
          <Text style={[type.caption, { paddingHorizontal: space.xl }]}>Nothing on this day.</Text>
        )}
        {picked >= today ? (
          <Row style={{ justifyContent: 'center', marginTop: space.lg }}>
            <Button label="Add a reminder for this day" icon="add" small variant="ghost" onPress={() => router.push({ pathname: '/reminder', params: { date: ymd(picked) } })} />
          </Row>
        ) : null}
      </View>
    </FadeIn>
  );
}
