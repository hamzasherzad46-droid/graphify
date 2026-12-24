import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, DateTile, Empty, FadeIn, Group, IconButton, IconTile, ListItem, PressableScale, Row, Screen, Section, Segmented, Tag } from '@/components/ui';
import { AssignmentCard } from '@/components/items';
import { MonthCalendar } from '@/components/month';
import { Timetable, TimetableRow, weekHours } from '@/components/timetable';
import { moduleById, sessionsOn, useApp } from '@/store';
import { useNow } from '@/lib/useNow';
import { weekClashes } from '@/lib/clashes';
import { breakOn } from '@/lib/classes';
import { showToast, useJustAdded } from '@/lib/toast';
import { changeWords, isLink, syncCalendar } from '@/lib/calendar-sync';
import { colors, space, type } from '@/lib/theme';
import { addDays, DAY_NAMES, DAY_SHORT, daysUntil, fmtDate, fmtTime, isSameDay, minutesOf, startOfWeek, timeAgo, weekday } from '@/lib/date';
import type { ClassSession } from '@/data/types';

type Tab = 'Timetable' | 'Calendar' | 'Coursework';

export default function Plan() {
  const s = useApp();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>('Timetable');
  useEffect(() => {
    if (params.tab === 'Coursework' || params.tab === 'Calendar') setTab(params.tab);
  }, [params.tab]);

  return (
    <Screen
      title="Plan"
      right={
        <IconButton
          icon="add"
          label={tab === 'Calendar' ? 'New reminder' : tab === 'Timetable' ? 'Add a class' : 'Add coursework'}
          onPress={() => (tab === 'Calendar' ? router.push('/reminder') : router.push({ pathname: '/add', params: { type: tab === 'Timetable' ? 'class' : 'assignment' } }))}
        />
      }
    >
      <Segmented options={['Timetable', 'Calendar', 'Coursework'] as Tab[]} value={tab} onChange={setTab} style={{ marginHorizontal: space.xl }} />
      {tab === 'Timetable' ? <Week /> : tab === 'Calendar' ? <MonthCalendar /> : <Coursework />}
    </Screen>
  );
}

/**
 * The timetable, laid out like a printed one: the week down the side, the day's hours across.
 * Classes repeat every week, so there's no week to page through.
 */
function Week() {
  const s = useApp();
  const now = useNow();
  const monday = startOfWeek(now);
  const todayIdx = weekday(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // Weekdays always; Saturday and Sunday only if something is on.
  const rows: TimetableRow[] = [0, 1, 2, 3, 4, 5, 6]
    .map((i) => ({ key: String(i), label: DAY_SHORT[i], today: i === todayIdx, highlight: i === todayIdx, classes: sessionsOn(s, addDays(monday, i)) }))
    .filter((r, i) => i < 5 || r.classes.length > 0);

  // The next class: the one on now, or the next to start, looking ahead up to a week.
  let next: { c: ClassSession; inDays: number } | undefined;
  for (let k = 0; k < 7 && !next; k++) {
    const c = sessionsOn(s, addDays(now, k)).find((x) => k > 0 || minutesOf(x.end) > nowMin);
    if (c) next = { c, inDays: k };
  }
  const nextLive = next && next.inDays === 0 && minutesOf(next.c.start) <= nowMin;
  const nextWhen = !next
    ? ''
    : nextLive
      ? `Until ${next.c.end}`
      : `${next.inDays === 0 ? 'Today' : next.inDays === 1 ? 'Tomorrow' : DAY_NAMES[weekday(addDays(now, next.inDays))]} at ${next.c.start}`;

  // After adding a class, scroll to it and point it out for a few seconds.
  const added = useJustAdded();
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    const c = added && Date.now() - added.at < 10000 ? s.sessions.find((x) => x.id === added.id) : undefined;
    if (!c) return;
    setFlash(c.id);
    const t = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(t);
  }, [added?.at]);
  const flashed = flash ? s.sessions.find((x) => x.id === flash) : undefined;
  const focus = flashed ? minutesOf(flashed.start) : next ? minutesOf(next.c.start) : nowMin;

  const clashes = weekClashes(s, monday);

  // Exams and deadlines still to come this week.
  const weekEnd = addDays(monday, 7);
  const inWeek = (iso: string) => new Date(iso) >= now && new Date(iso) < weekEnd;
  const also = [
    ...s.exams.filter((e) => inWeek(e.date)).map((e) => ({ id: e.id, at: e.date, kind: 'Exam', title: e.title, moduleId: e.moduleId, go: `/exam/${e.id}` })),
    ...s.assignments.filter((a) => !a.submitted && inWeek(a.due)).map((a) => ({ id: a.id, at: a.due, kind: 'Due', title: a.title, moduleId: a.moduleId, go: `/assignment/${a.id}` })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const away = breakOn(s, now);
  if (!s.sessions.length) {
    return (
      <FadeIn>
        <View style={{ marginTop: space.xl }}>
          <Empty
            icon="calendar-outline"
            title="No classes yet"
            body="Add your classes, or sync your university timetable, and your week will appear here."
            action="Add a class"
            onAction={() => router.push({ pathname: '/add', params: { type: 'class' } })}
          />
        </View>
        <SyncLink />
      </FadeIn>
    );
  }

  return (
    <FadeIn>
      {away ? (
        <Group style={{ marginTop: space.xl }}>
          <ListItem title="Weekly classes are paused" subtitle={`Back on ${fmtDate(addDays(new Date(`${away.to}T12:00:00`), 1))}. Tap to change it.`} left={<IconTile icon="pause-circle-outline" />} onPress={() => router.push('/breaks' as never)} />
        </Group>
      ) : null}
      {next && (
        <PressableScale
          onPress={() => router.push(`/class/${next.c.id}`)}
          haptic={false}
          scaleTo={0.99}
          accessibilityLabel={`Next class: ${next.c.title}, ${nextWhen}`}
          style={{ marginHorizontal: space.xl, marginTop: space.xl, flexDirection: 'row', alignItems: 'stretch', gap: 14 }}
        >
          <View style={{ width: 3, borderRadius: 2, backgroundColor: moduleById(s, next.c.moduleId).color }} />
          <View style={{ flex: 1 }}>
            <Text style={[type.micro, { color: nextLive ? colors.danger : colors.textFaint }]}>{nextLive ? 'On now' : 'Next class'}</Text>
            <Text style={[type.bodyStrong, { marginTop: 4 }]} numberOfLines={1}>
              {next.c.title}
            </Text>
            <Text style={[type.caption, { marginTop: 1 }]} numberOfLines={1}>
              {nextWhen} · {next.c.room}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color={colors.textFaint} style={{ alignSelf: 'center' }} />
        </PressableScale>
      )}

      {clashes.length > 0 && (
        <PressableScale
          onPress={() => router.push(`/class/${clashes[0].b.id}`)}
          haptic={false}
          scaleTo={0.99}
          accessibilityRole="button"
          accessibilityLabel={`Timetable clash: ${clashes[0].a.title} and ${clashes[0].b.title}. Open to change one`}
          style={{ marginHorizontal: space.xl, marginTop: space.lg, flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}
        >
          <Ionicons name="warning-outline" size={18} color={colors.warning} style={{ marginTop: 1 }} />
          <Text style={[type.caption, { flex: 1, color: colors.text }]}>
            <Text style={{ fontWeight: '700' }}>{clashes.length === 1 ? 'Clash' : `${clashes.length} clashes`}: </Text>
            {clashes[0].a.title} and {clashes[0].b.title} overlap on {DAY_NAMES[weekday(clashes[0].date)]} ({clashes[0].b.start}–{clashes[0].a.end < clashes[0].b.end ? clashes[0].a.end : clashes[0].b.end}). Tap to change one.
          </Text>
        </PressableScale>
      )}

      <View style={{ paddingHorizontal: space.md, marginTop: space.lg }}>
        <Timetable rows={rows} now={now} hours={weekHours(rows.flatMap((r) => r.classes))} focus={focus} focusKey={flash ? `added-${flash}` : 'week'} flash={flash} />
      </View>

      {also.length > 0 && (
        <Section title="Also this week">
          <Group>
            {also.map((x) => {
              const d = new Date(x.at);
              return (
                <ListItem
                  key={x.id}
                  eyebrow={`${x.kind} ${isSameDay(d, now) ? 'today' : DAY_NAMES[weekday(d)]} at ${fmtTime(x.at)}`}
                  eyebrowColor={x.kind === 'Exam' ? colors.lavenderInk : colors.danger}
                  title={x.title}
                  subtitle={moduleById(s, x.moduleId).name}
                  left={<DateTile date={x.at} color={x.kind === 'Exam' ? colors.lavenderInk : colors.danger} />}
                  onPress={() => router.push(x.go as never)}
                />
              );
            })}
          </Group>
        </Section>
      )}

      <SyncLink />
      {!away && s.sessions.some((c) => c.day !== undefined) ? (
        <PressableScale onPress={() => router.push('/breaks' as never)} style={{ alignSelf: 'center', padding: space.sm }}>
          <Row gap={6}>
            <Ionicons name="pause-circle-outline" size={16} color={colors.blue} />
            <Text style={[type.caption, { color: colors.blue, fontWeight: '600' }]}>Pause classes for a holiday</Text>
          </Row>
        </PressableScale>
      ) : null}
    </FadeIn>
  );
}

function SyncLink() {
  const s = useApp();
  const [busy, setBusy] = useState(false);
  const linked = isLink(s.calendarUrl);
  const sync = s.calendarSync;
  const open = () => router.push({ pathname: '/add', params: { type: 'calendar' } });
  if (!linked)
    return (
      <PressableScale onPress={open} style={{ alignSelf: 'center', marginTop: space.xxl, padding: space.sm }}>
        <Row gap={6}>
          <Ionicons name="sync-outline" size={15} color={colors.blue} />
          <Text style={[type.caption, { color: colors.blue, fontWeight: '600' }]}>{s.calendarUrl ? 'Re-sync university timetable' : 'Sync from your university timetable'}</Text>
        </Row>
      </PressableScale>
    );
  const now = async () => {
    setBusy(true);
    try {
      const r = await syncCalendar();
      const words = changeWords(r);
      showToast({ title: words ? 'Timetable updated' : 'Timetable up to date', body: words ? `From your university: ${words}.` : `${r.total} classes, nothing new.`, icon: 'sync-outline', quiet: true });
    } catch {
      // The reason is shown below.
    } finally {
      setBusy(false);
    }
  };
  const failed = !!sync?.error && (!sync.at || (sync.errorAt || '') > sync.at);
  return (
    <View style={{ alignItems: 'center', marginTop: space.xxl, paddingHorizontal: space.xl, gap: space.sm }}>
      <Text style={[type.caption, { textAlign: 'center' }]}>
        {sync?.at ? `University timetable synced ${timeAgo(sync.at) === 'now' ? 'just now' : `${timeAgo(sync.at)} ago`}` : 'University timetable linked'}
      </Text>
      {failed ? (
        <Text style={[type.caption, { color: colors.danger, textAlign: 'center', lineHeight: 21 }]} accessibilityRole="alert">
          {sync!.error}
        </Text>
      ) : null}
      <Row gap={space.sm}>
        <Button label="Sync now" icon="sync-outline" small variant="secondary" loading={busy} onPress={now} />
        <Button label="Change link" small variant="ghost" onPress={open} />
      </Row>
    </View>
  );
}

function Coursework() {
  const s = useApp();
  const [filter, setFilter] = useState<'Active' | 'Submitted'>('Active');
  const list = s.assignments.filter((a) => (filter === 'Active' ? !a.submitted : a.submitted)).sort((a, b) => a.due.localeCompare(b.due));
  const overdue = list.filter((a) => !a.submitted && daysUntil(a.due) < 0).length;
  return (
    <FadeIn>
      <Row style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
        <Chip label="Active" active={filter === 'Active'} onPress={() => setFilter('Active')} />
        <Chip label="Submitted" active={filter === 'Submitted'} onPress={() => setFilter('Submitted')} />
        {overdue > 0 && <Tag label={`${overdue} overdue`} color={colors.danger} bg={colors.dangerSoft} />}
      </Row>
      <View style={{ paddingHorizontal: space.xl, gap: space.md, marginTop: space.xl }}>
        {list.map((a) => (
          <AssignmentCard key={a.id} a={a} />
        ))}
        {!list.length && (
          <Empty
            flush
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
