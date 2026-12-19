import { useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  Avatar,
  Beacon,
  Button,
  Card,
  Check,
  Group,
  HeroEyebrow,
  IconTile,
  HeroText,
  HeroTitle,
  ListItem,
  LiveBar,
  PressableScale,
  Row,
  Screen,
  Section,
} from '@/components/ui';
import { dayHours, Timetable } from '@/components/timetable';
import { actions, getState, moduleById, sessionsOn, useApp } from '@/store';
import { dayName, nextClass, priorities, reminderDue, reminderWhen, todaysReminders, type Priority } from '@/lib/today';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';
import { clock, leftMs, ROUNDS, useSecond } from '@/lib/focus';
import { DAY_NAMES, fmtDate, greeting, minutesOf, weekday } from '@/lib/date';

const TONE = () => ({ danger: colors.danger, warning: colors.warning, blue: colors.blue, lavender: colors.lavenderInk, muted: colors.textMuted });

/**
 * Today: the student's command centre. The next class, then what to get done today (deadlines
 * included), their own reminders, and the shape of the day. Deadlines in full live in Plan.
 */
export default function Today() {
  const s = useApp();
  const now = useNow();
  const first = s.profile.name.split(' ')[0];
  const mins = now.getHours() * 60 + now.getMinutes();
  const today = sessionsOn(s, now);
  const left = today.filter((c) => minutesOf(c.end) > mins);
  const next = nextClass(s, now);
  const date = `${DAY_NAMES[weekday(now)]} ${fmtDate(now).split(' ').slice(1).join(' ')}`;

  return (
    <Screen
      subtitle={s.studyStreak > 1 ? `${date} · ${s.studyStreak}-day study streak` : date}
      title={`${greeting(now)}${first ? `, ${first}` : ''}`}
      right={
        <PressableScale onPress={() => router.push('/profile')} accessibilityLabel="Profile">
          <Avatar name={s.profile.name || 'You'} color={colors.lavenderInk} size={40} photo={s.profile.photo?.uri} />
        </PressableScale>
      }
    >
      <View style={{ paddingHorizontal: space.xl }}>
        {s.timer ? <FocusRunning /> : null}
        <NextClassHero next={next} hasClasses={s.sessions.length > 0} />
      </View>

      <Priorities />
      <Reminders />

      {today.length > 1 && (
        <Section title="Today’s classes" action="Full week" onAction={() => router.push('/plan')}>
          <View style={{ paddingHorizontal: space.md }}>
            <Timetable
              rows={[{ key: 'today', today: true, classes: today }]}
              showLabels={false}
              now={now}
              hours={dayHours(today)}
              focus={minutesOf((today.find((c) => minutesOf(c.start) > mins) ?? left[0] ?? today[today.length - 1]).start)}
              focusKey="today"
            />
          </View>
        </Section>
      )}
    </Screen>
  );
}

/** The class on now or next: counts down, then fills while it's on. Looks ahead to later in the week. */
function NextClassHero({ next, hasClasses }: { next: ReturnType<typeof nextClass>; hasClasses: boolean }) {
  const s = useApp();
  const now = useNow();
  const mins = now.getHours() * 60 + now.getMinutes();

  if (!next) {
    return (
      <Card tone="navy" style={{ padding: space.xl }}>
        <HeroEyebrow>{hasClasses ? 'No classes this week' : 'Your timetable'}</HeroEyebrow>
        <HeroTitle>{hasClasses ? 'Enjoy the breathing room.' : 'Add your classes to see the next one here.'}</HeroTitle>
        {!hasClasses && (
          <Button label="Add your timetable" icon="add" variant="accent" small onPress={() => router.push({ pathname: '/add', params: { type: 'class' } })} style={{ alignSelf: 'flex-start', marginTop: space.xl }} />
        )}
      </Card>
    );
  }

  const { c, inDays, live } = next;
  const m = moduleById(s, c.moduleId);
  const startsIn = minutesOf(c.start) - mins;
  const length = minutesOf(c.end) - minutesOf(c.start);
  const progress = live ? (mins - minutesOf(c.start)) / Math.max(1, length) : 0;
  const what = `Next ${c.kind === 'Other' ? 'class' : c.kind.toLowerCase()}`;
  const label =
    inDays > 0
      ? `${what} · ${dayName(inDays, now)}`
      : live
        ? `On now · ${minutesOf(c.end) - mins} min left`
        : startsIn < 60
          ? `${what} · in ${startsIn} min`
          : startsIn < 180
            ? `${what} · in ${Math.floor(startsIn / 60)} h${startsIn % 60 ? ` ${startsIn % 60} min` : ''}`
            : `${what} · today`;

  return (
    <Card tone="navy" style={{ padding: space.xl }}>
      <Row gap={8}>
        <Beacon color={live ? '#5BE3A1' : colors.blue} size={7} />
        <HeroEyebrow color={live ? '#8EF0C0' : colors.lavender} style={{ flexShrink: 1 }}>
          {label}
        </HeroEyebrow>
      </Row>
      <HeroTitle>{c.title}</HeroTitle>
      <HeroText lines={1}>
        {c.start}–{c.end} · {m.name}
      </HeroText>
      <View style={{ marginVertical: space.lg }}>
        {live ? <LiveBar value={progress} color="#5BE3A1" /> : <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.1)' }} />}
      </View>
      <Row style={{ justifyContent: 'space-between' }} gap={space.md}>
        <Row gap={8} style={{ flex: 1 }}>
          <Ionicons name="location-outline" size={16} color={colors.lavender} />
          <Text style={{ color: colors.white, fontSize: 14, flexShrink: 1 }} numberOfLines={1}>
            {c.room}
          </Text>
        </Row>
        {inDays === 0 ? (
          <Button
            label="Record"
            icon="mic"
            variant="accent"
            small
            onPress={() => router.push({ pathname: '/record', params: { moduleId: c.moduleId, title: c.title } })}
          />
        ) : (
          <Button label="Full week" variant="light" small onPress={() => router.push('/plan')} />
        )}
      </Row>
    </Card>
  );
}

/** What to get done today, worked out from coursework, flashcards, revision plans and today's classes. */
function Priorities() {
  const s = useApp();
  const now = useNow();
  const list = priorities(s, now);
  // The top three, so Today stays calm; the rest are one tap away.
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, 3);
  const more = list.length - shown.length;
  const done = list.filter((p) => p.done).length;
  const allDone = done === list.length;
  const tone = TONE();

  const tick = (p: Priority) => {
    if (!p.toggle) return p.open();
    const finishing = !p.done;
    p.toggle();
    if (finishing && priorities(getState(), new Date()).every((x) => x.done)) {
      showToast({ title: 'Today’s priorities done', body: 'That’s everything on the list. Nice work.' });
    }
  };

  return (
    <Section title="Today’s priorities" right={<Text style={[type.caption, { fontWeight: '600', color: allDone ? colors.success : colors.textMuted }]}>{allDone ? 'All done' : `${done} of ${list.length} done`}</Text>}>
      <Group>
        {shown.map((p) => (
          <ListItem
            key={p.key}
            eyebrow={p.eyebrow}
            eyebrowColor={p.done ? colors.textFaint : tone[p.tone]}
            title={p.title}
            subtitle={p.subtitle}
            done={p.done}
            left={<Check done={p.done} onPress={() => tick(p)} label={p.toggle ? `${p.done ? 'Untick' : 'Tick off'} ${p.title}` : `Open ${p.title}`} />}
            onPress={p.open}
          />
        ))}
        {more > 0 ? (
          <Pressable onPress={() => setAll(true)} style={{ paddingVertical: 16, paddingHorizontal: space.lg }} accessibilityRole="button">
            <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Show {more} more</Text>
          </Pressable>
        ) : null}
      </Group>
    </Section>
  );
}

/** The student's own reminders: overdue first, then today, then the next couple of days. */
function Reminders() {
  const s = useApp();
  const now = useNow();
  const [all, setAll] = useState(false);
  const [draft, setDraft] = useState('');
  const { list, later } = todaysReminders(s, now, all);

  const add = () => {
    const t = draft.trim();
    if (!t) return;
    actions.addReminder(t, reminderDue(0));
    setDraft('');
    showToast({ title: 'Reminder added', body: 'For today. Tap it to set a time or another day.' });
  };
  const toggle = (id: string, done: boolean) => {
    const before = (getState().reminders || []).find((r) => r.id === id);
    actions.toggleReminder(id);
    if (done || !before) return;
    const after = (getState().reminders || []).find((r) => r.id === id);
    if (before.repeat && after && !after.done) {
      // A repeating reminder moves on to its next day or week.
      const next = reminderWhen({ ...after, repeat: undefined }, new Date()).label;
      showToast({ title: 'Done', body: `Next one: ${next}.`, icon: 'checkmark-circle', quiet: true, action: { label: 'Undo', onPress: () => actions.putReminder(before) } }, 4500);
    } else showToast({ title: 'Ticked off', icon: 'checkmark-circle', quiet: true, action: { label: 'Undo', onPress: () => actions.toggleReminder(id) } }, 3500);
  };

  return (
    <Section title="Reminders" action="New" onAction={() => router.push('/reminder')}>
      <Group>
        {list.map((r) => {
          const when = reminderWhen(r, now);
          return (
            <ListItem
              key={r.id}
              eyebrow={r.due ? when.label : undefined}
              eyebrowColor={r.done ? colors.textFaint : when.overdue ? colors.danger : colors.textMuted}
              title={r.text}
              done={r.done}
              left={<Check done={r.done} onPress={() => toggle(r.id, r.done)} label={`${r.done ? 'Untick' : 'Tick off'} ${r.text}`} />}
              onPress={() => router.push({ pathname: '/reminder', params: { id: r.id } })}
            />
          );
        })}
        {later > 0 ? (
          <Pressable onPress={() => setAll(true)} style={{ paddingVertical: 16, paddingHorizontal: space.lg }} accessibilityRole="button">
            <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>
              Show {later} later {later === 1 ? 'reminder' : 'reminders'}
            </Text>
          </Pressable>
        ) : null}
        {/* Quick add for today, without leaving the screen. */}
        <Row gap={space.md} style={{ paddingLeft: space.lg, paddingRight: space.md, minHeight: 60 }}>
          <Ionicons name="add-circle" size={26} color={colors.blue} />
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={list.length ? 'Add another for today' : 'Add a reminder for today'}
            placeholderTextColor={colors.textFaint}
            onSubmitEditing={add}
            returnKeyType="done"
            maxLength={140}
            blurOnSubmit={false}
            accessibilityLabel="New reminder"
            style={[
              { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 16 },
              Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            ]}
          />
          {draft.trim() ? <Button label="Add" small onPress={add} style={{ height: 36, paddingHorizontal: space.md }} /> : null}
        </Row>
      </Group>
    </Section>
  );
}

/** The focus timer, while it's going: time left, and a way back to it. */
function FocusRunning() {
  const s = useApp();
  const now = useSecond();
  const t = s.timer;
  if (!t) return null;
  const m = t.moduleId ? s.modules.find((x) => x.id === t.moduleId) : undefined;
  const paused = t.pausedLeft != null;
  const title =
    t.phase === 'ready'
      ? `Round ${t.round} of ${ROUNDS} is next`
      : `${t.phase === 'focus' ? 'Focus' : t.phase === 'long' ? 'Long break' : 'Break'} · ${clock(leftMs(t, now))}${paused ? ' · paused' : ' left'}`;
  return (
    <Group style={{ marginHorizontal: 0, marginBottom: space.md }}>
      <ListItem
        title={title}
        subtitle={t.phase === 'ready' ? 'Tap to start it' : m?.name ?? (t.phase === 'focus' ? 'Focus timer' : 'Back to it soon')}
        left={<IconTile icon={t.phase === 'focus' ? 'timer-outline' : t.phase === 'ready' ? 'play-outline' : 'cafe-outline'} color={t.phase === 'focus' ? colors.blue : colors.success} bg={t.phase === 'focus' ? colors.blueSoft : colors.successSoft} />}
        onPress={() => router.push('/focus' as never)}
      />
    </Group>
  );
}
