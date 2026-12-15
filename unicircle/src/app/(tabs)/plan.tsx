import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Chip, Empty, FadeIn, Group, IconButton, ListItem, PressableScale, Row, Screen, Segmented, Tag } from '@/components/ui';
import { AssignmentCard, ClassRow } from '@/components/items';
import { sessionsOn, useApp } from '@/store';
import { useNow } from '@/lib/useNow';
import { useJustAdded } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';
import { addDays, DAY_NAMES, DAY_SHORT, daysUntil, fmtTime, isSameDay, startOfWeek, weekday } from '@/lib/date';

type Tab = 'Timetable' | 'Coursework';

export default function Plan() {
  const s = useApp();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>('Timetable');
  useEffect(() => {
    if (params.tab === 'Coursework') setTab('Coursework');
  }, [params.tab]);

  return (
    <Screen
      title="Plan"
      right={<IconButton icon="add" label="Add" onPress={() => router.push({ pathname: '/add', params: { type: tab === 'Timetable' ? 'class' : 'assignment' } })} />}
    >
      <Segmented options={['Timetable', 'Coursework'] as Tab[]} value={tab} onChange={setTab} style={{ marginHorizontal: space.xl }} />
      {tab === 'Timetable' ? <Week /> : <Coursework />}
    </Screen>
  );
}

/** The timetable: pick a day, see that day's classes. Classes repeat every week, so there's no week to page through. */
function Week() {
  const s = useApp();
  const now = useNow();
  const monday = startOfWeek(now);
  const todayIdx = weekday(now);
  // Weekdays always; Saturday and Sunday only if something is on.
  const days = [0, 1, 2, 3, 4, 5, 6].filter((i) => i < 5 || sessionsOn(s, addDays(monday, i)).length > 0);
  const [day, setDay] = useState(days.includes(todayIdx) ? todayIdx : 0);
  // After adding a class, show its day and point it out for a few seconds.
  const added = useJustAdded();
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    const c = added && Date.now() - added.at < 10000 ? s.sessions.find((x) => x.id === added.id) : undefined;
    if (!c) return;
    if (c.day !== undefined) setDay(c.day);
    setFlash(c.id);
    const t = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(t);
  }, [added?.at]);
  const date = addDays(monday, day);
  const isToday = day === todayIdx;
  const classes = sessionsOn(s, date);
  const also = [
    ...s.exams.filter((e) => isSameDay(new Date(e.date), date)).map((e) => ({ id: e.id, icon: 'school-outline' as const, text: `Exam: ${e.title}`, time: fmtTime(e.date), go: `/exam/${e.id}` })),
    ...s.assignments
      .filter((a) => !a.submitted && isSameDay(new Date(a.due), date))
      .map((a) => ({ id: a.id, icon: 'flag-outline' as const, text: `Due: ${a.title}`, time: fmtTime(a.due), go: `/assignment/${a.id}` })),
  ];

  return (
    <FadeIn>
      <Row gap={space.sm} style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
        {days.map((i) => {
          const active = i === day;
          return (
            <PressableScale
              key={i}
              onPress={() => setDay(i)}
              accessibilityLabel={DAY_NAMES[i]}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radius.pill, backgroundColor: active ? colors.navy : 'transparent' }}
            >
              <Text style={{ fontSize: 14, fontWeight: '700', color: active ? colors.white : i === todayIdx ? colors.blue : colors.textMuted }}>{DAY_SHORT[i]}</Text>
            </PressableScale>
          );
        })}
      </Row>

      <Text style={[type.heading, { marginHorizontal: space.xl, marginTop: space.xl, marginBottom: space.md }]}>
        {isToday ? 'Today' : DAY_NAMES[day]}
        <Text style={[type.caption, { fontSize: 14 }]}>{`  ${classes.length ? `${classes.length} ${classes.length === 1 ? 'class' : 'classes'}` : ''}`}</Text>
      </Text>
      <View style={{ paddingHorizontal: space.xl, gap: space.sm }}>
        {classes.map((c) => (
          <ClassRow key={c.id} s={c} now={isToday ? now : undefined} added={flash === c.id} />
        ))}
        {!classes.length && <Text style={[type.body, { color: colors.textMuted, paddingVertical: space.lg }]}>No classes.</Text>}
      </View>

      {also.length > 0 && (
        <>
          <Text style={[type.micro, { marginHorizontal: space.xl, marginTop: space.xl, marginBottom: space.sm }]}>Also {isToday ? 'today' : `on ${DAY_NAMES[day]}`}</Text>
          <Group>
            {also.map((x) => (
              <ListItem key={x.id} title={x.text} subtitle={x.time} left={<Ionicons name={x.icon} size={18} color={colors.danger} />} onPress={() => router.push(x.go as never)} />
            ))}
          </Group>
        </>
      )}

      <PressableScale onPress={() => router.push({ pathname: '/add', params: { type: 'calendar' } })} style={{ alignSelf: 'center', marginTop: space.xxl, padding: space.sm }}>
        <Row gap={6}>
          <Ionicons name="sync-outline" size={14} color={colors.blue} />
          <Text style={[type.caption, { color: colors.blue, fontWeight: '600' }]}>{s.calendarUrl ? 'Re-sync university timetable' : 'Sync from your university timetable'}</Text>
        </Row>
      </PressableScale>
    </FadeIn>
  );
}

function Coursework() {
  const s = useApp();
  const [filter, setFilter] = useState<'Active' | 'Submitted'>('Active');
  const list = s.assignments.filter((a) => (filter === 'Active' ? !a.submitted : a.submitted)).sort((a, b) => a.due.localeCompare(b.due));
  const overdue = list.filter((a) => !a.submitted && daysUntil(a.due) < 0).length;
  return (
    <FadeIn>
      <Row style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
        <Chip label="Active" active={filter === 'Active'} onPress={() => setFilter('Active')} />
        <Chip label="Submitted" active={filter === 'Submitted'} onPress={() => setFilter('Submitted')} />
        {overdue > 0 && <Tag label={`${overdue} overdue`} color={colors.danger} bg={colors.dangerSoft} />}
      </Row>
      <View style={{ paddingHorizontal: space.xl, gap: space.md, marginTop: space.lg }}>
        {list.map((a) => (
          <AssignmentCard key={a.id} a={a} />
        ))}
        {!list.length && (
          <Empty
            icon="document-text-outline"
            title={filter === 'Active' ? 'No active coursework' : 'Nothing submitted yet'}
            body="Add an assignment with its brief and deadline. UniCircle will plan it into steps."
            action="Add coursework"
            onAction={() => router.push({ pathname: '/add', params: { type: 'assignment' } })}
          />
        )}
      </View>
    </FadeIn>
  );
}
