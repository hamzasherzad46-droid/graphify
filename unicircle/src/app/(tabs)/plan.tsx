import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Chip, Empty, FadeIn, IconButton, PressableScale, Row, Screen, Section, Segmented, Tag } from '@/components/ui';
import { AssignmentCard, ClassRow, dueTone } from '@/components/items';
import { moduleById, sessionsOn, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { addDays, DAY_NAMES, DAY_SHORT, daysUntil, fmtDate, fmtTime, isSameDay, startOfWeek } from '@/lib/date';

type Tab = 'Week' | 'Coursework';

export default function Plan() {
  const s = useApp();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>('Week');
  useEffect(() => {
    if (params.tab === 'Coursework') setTab('Coursework');
  }, [params.tab]);

  return (
    <Screen
      title="Plan"
      subtitle="Timetable & coursework"
      right={<IconButton icon="add" tone="navy" label="Add" onPress={() => router.push({ pathname: '/add', params: { type: tab === 'Week' ? 'class' : 'assignment' } })} />}
    >
      <Segmented options={['Week', 'Coursework'] as Tab[]} value={tab} onChange={setTab} style={{ marginHorizontal: space.xl }} />
      {tab === 'Week' ? <Week /> : <Coursework />}
    </Screen>
  );
}

function Week() {
  const s = useApp();
  const [weekOffset, setWeekOffset] = useState(0);
  const now = new Date();
  const monday = addDays(startOfWeek(now), weekOffset * 7);
  const [selected, setSelected] = useState(weekOffset === 0 ? now : monday);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const classes = sessionsOn(s, selected);
  const deadlines = s.assignments.filter((a) => isSameDay(new Date(a.due), selected));
  const exams = s.exams.filter((e) => isSameDay(new Date(e.date), selected));

  return (
    <FadeIn>
      <Row style={{ justifyContent: 'space-between', paddingHorizontal: space.xl, marginTop: space.xl }}>
        <Text style={type.heading}>{weekOffset === 0 ? 'This week' : weekOffset === 1 ? 'Next week' : weekOffset === -1 ? 'Last week' : `w/c ${fmtDate(monday)}`}</Text>
        <Row>
          <IconButton
            icon="chevron-back"
            size={34}
            label="Previous week"
            onPress={() => {
              setWeekOffset(weekOffset - 1);
              setSelected(addDays(monday, -7));
            }}
          />
          <IconButton
            icon="chevron-forward"
            size={34}
            label="Next week"
            onPress={() => {
              setWeekOffset(weekOffset + 1);
              setSelected(addDays(monday, 7));
            }}
          />
        </Row>
      </Row>
      <Row gap={6} style={{ paddingHorizontal: space.xl, marginTop: space.md }}>
        {days.map((d, i) => {
          const active = isSameDay(d, selected);
          const isToday = isSameDay(d, now);
          const busy = sessionsOn(s, d).length;
          const due = s.assignments.some((a) => isSameDay(new Date(a.due), d)) || s.exams.some((e) => isSameDay(new Date(e.date), d));
          return (
            <PressableScale
              key={i}
              onPress={() => setSelected(d)}
              style={{
                flex: 1,
                alignItems: 'center',
                paddingVertical: 10,
                borderRadius: radius.md,
                backgroundColor: active ? colors.navy : colors.surface,
                borderWidth: 1,
                borderColor: active ? colors.navy : isToday ? colors.blue : colors.border,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: active ? colors.lavender : colors.textMuted }}>{DAY_SHORT[i]}</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: active ? colors.white : colors.navy, marginTop: 2 }}>{d.getDate()}</Text>
              <Row gap={3} style={{ height: 6, marginTop: 4 }}>
                {Array.from({ length: Math.min(busy, 3) }).map((_, j) => (
                  <View key={j} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: active ? colors.lavender : colors.lavenderInk }} />
                ))}
                {due && <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: colors.danger }} />}
              </Row>
            </PressableScale>
          );
        })}
      </Row>

      <Section title={DAY_NAMES[(selected.getDay() + 6) % 7]}>
        <View style={{ paddingHorizontal: space.xl, gap: space.sm }}>
          {exams.map((e) => (
            <Card key={e.id} tone="lavender" onPress={() => router.push(`/exam/${e.id}`)} style={{ padding: space.md }}>
              <Row gap={space.md}>
                <Ionicons name="school" size={20} color={colors.lavenderInk} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>{e.title}</Text>
                  <Text style={type.caption}>
                    {fmtTime(e.date)} · {e.room}
                  </Text>
                </View>
              </Row>
            </Card>
          ))}
          {deadlines.map((a) => (
            <Card key={a.id} onPress={() => router.push(`/assignment/${a.id}`)} style={{ padding: space.md, borderWidth: 1, borderColor: dueTone(a.due).bg }}>
              <Row gap={space.md}>
                <Ionicons name="flag" size={18} color={colors.danger} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong} numberOfLines={1}>
                    {a.title}
                  </Text>
                  <Text style={type.caption}>
                    Deadline {fmtTime(a.due)} · {moduleById(s, a.moduleId).code}
                  </Text>
                </View>
              </Row>
            </Card>
          ))}
          {classes.map((c) => (
            <ClassRow key={c.id} s={c} now={isSameDay(selected, now) ? now : undefined} />
          ))}
          {!classes.length && !deadlines.length && !exams.length && <Empty icon="sunny-outline" title="A free day" body="No classes or deadlines. Perfect for focused study." />}
        </View>
      </Section>

      <Section title="Timetable sync">
        <View style={{ paddingHorizontal: space.xl }}>
          <Card tone="blue">
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="sync" size={20} color={colors.blue} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>{s.calendarUrl ? 'University calendar connected' : 'Sync your university timetable'}</Text>
                <Text style={[type.caption, { marginTop: 2, lineHeight: 19 }]}>
                  {s.calendarUrl
                    ? `${s.sessions.filter((x) => x.source === 'calendar').length} classes imported. Re-sync any time your timetable changes.`
                    : 'Paste the iCal link from your university’s timetable page. Rooms and times update automatically.'}
                </Text>
                <Button
                  label={s.calendarUrl ? 'Re-sync' : 'Connect calendar'}
                  icon="link"
                  small
                  variant="accent"
                  style={{ alignSelf: 'flex-start', marginTop: space.md }}
                  onPress={() => router.push({ pathname: '/add', params: { type: 'calendar' } })}
                />
              </View>
            </Row>
          </Card>
        </View>
      </Section>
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
