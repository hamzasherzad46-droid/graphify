import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Card, FadeIn, LiveBar, Beacon, Group, IconButton, IconTile, ListItem, ModuleDot, PressableScale, Ring, Row, Screen, Section } from '@/components/ui';
import { ClassRow, dueTone } from '@/components/items';
import { dueCards, examReadiness, moduleById, sessionsOn, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { budget, gbp, spentThisWeek } from '@/lib/money';
import { useNow } from '@/lib/useNow';
import { daysUntil, DAY_NAMES, fmtDate, greeting, minutesOf, relativeDay, weekday } from '@/lib/date';

export default function Today() {
  const s = useApp();
  const now = useNow();
  const mins = now.getHours() * 60 + now.getMinutes();
  const today = sessionsOn(s, now);
  const next = today.find((c) => minutesOf(c.end) > mins);
  const rest = today.filter((c) => c !== next);
  const upcoming = s.assignments.filter((a) => !a.submitted && daysUntil(a.due) >= 0).sort((a, b) => a.due.localeCompare(b.due));
  const cardsDue = s.decks.reduce((a, d) => a + dueCards(d), 0);
  const exam = [...s.exams].filter((e) => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  const first = s.profile.name.split(' ')[0];
  const moneyLeft = Math.max(0, budget(s.money).leftWeekly) - spentThisWeek(s.money.spends).reduce((a, x) => a + x.amount, 0);

  // Live state for the hero: counts down to the next class, then fills while it's on.
  let nextLabel = '';
  let live = false;
  let progress = 0;
  if (next) {
    const startsIn = minutesOf(next.start) - mins;
    const length = minutesOf(next.end) - minutesOf(next.start);
    live = startsIn <= 0;
    progress = live ? (mins - minutesOf(next.start)) / Math.max(1, length) : 0;
    const left = minutesOf(next.end) - mins;
    nextLabel = live
      ? `On now · ${left} min left`
      : startsIn < 60
        ? `Starts in ${startsIn} min`
        : startsIn < 180
          ? `In ${Math.floor(startsIn / 60)} h${startsIn % 60 ? ` ${startsIn % 60} min` : ''}`
          : `Next · ${next.start}`;
  }

  return (
    <Screen
      subtitle={`${DAY_NAMES[weekday(now)]} ${fmtDate(now).split(' ').slice(1).join(' ')}`}
      title={`${greeting(now)}${first ? `, ${first}` : ''}`}
      right={
        <PressableScale onPress={() => router.push('/profile')} accessibilityLabel="Profile">
          <Avatar name={s.profile.name || 'You'} color={colors.lavenderInk} size={40} photo={s.profile.photo?.uri} />
        </PressableScale>
      }
    >
      {/* Focus: the one thing happening next */}
      <FadeIn style={{ paddingHorizontal: space.xl }}>
        {next ? (
          <Card tone="navy" style={{ padding: space.xl }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={8}>
                {live ? <Beacon color="#5BE3A1" size={7} /> : <Beacon color={colors.blue} size={7} />}
                <Text style={{ color: live ? '#8EF0C0' : colors.lavender, fontWeight: '600', fontSize: 14 }}>{nextLabel}</Text>
              </Row>
              <Text style={{ color: 'rgba(255,255,255,0.68)', fontSize: 14 }}>
                {next.start} – {next.end}
              </Text>
            </Row>
            <Text style={{ color: colors.white, fontSize: 24, fontWeight: '700', letterSpacing: -0.5, marginTop: space.lg }}>{next.title}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 14, marginTop: 6 }}>
              {moduleById(s, next.moduleId).name} · {next.kind}
            </Text>
            <View style={{ marginVertical: space.lg }}>
              {live ? <LiveBar value={progress} color="#5BE3A1" /> : <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.08)' }} />}
            </View>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={8} style={{ flex: 1 }}>
                <Ionicons name="location-outline" size={16} color={colors.lavender} />
                <Text style={{ color: colors.white, fontSize: 14 }} numberOfLines={1}>
                  {next.room}
                </Text>
              </Row>
              <PressableScale
                onPress={() => router.push({ pathname: '/record', params: { moduleId: next.moduleId, title: next.title } })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.white, paddingHorizontal: 16, height: 36, borderRadius: radius.pill }}
              >
                <Ionicons name="mic" size={14} color={colors.navy} />
                <Text style={{ color: colors.navy, fontWeight: '700', fontSize: 14 }}>Record</Text>
              </PressableScale>
            </Row>
          </Card>
        ) : (
          <Card tone="navy" style={{ padding: space.xl }}>
            <Text style={{ color: colors.lavender, fontWeight: '600', fontSize: 14 }}>{today.length ? 'Classes finished for today' : 'No classes today'}</Text>
            <Text style={{ color: colors.white, fontSize: 20, fontWeight: '700', letterSpacing: -0.4, marginTop: space.md, lineHeight: 27 }}>
              {upcoming[0] ? 'A good time to make progress on your coursework.' : 'Enjoy the breathing room.'}
            </Text>
          </Card>
        )}
      </FadeIn>

      {/* Quiet summary line instead of a row of stat cards */}
      <FadeIn delay={60}>
        <PressableScale onPress={() => router.push('/study')} haptic={false} style={{ marginHorizontal: space.xl, marginTop: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
          <Row gap={6}>
            <Ionicons name="layers-outline" size={15} color={colors.textMuted} />
            <Text style={type.caption}>{cardsDue} cards to review</Text>
          </Row>
          <Row gap={6}>
            <Ionicons name="flame-outline" size={15} color={colors.textMuted} />
            <Text style={type.caption}>{s.studyStreak}-day streak</Text>
          </Row>
        </PressableScale>
      </FadeIn>

      {rest.length > 0 && (
        <Section title="Later today" action="Timetable" onAction={() => router.push('/plan')}>
          <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
            {rest.map((c) => (
              <ClassRow key={c.id} s={c} now={now} />
            ))}
          </View>
        </Section>
      )}

      <Section title="Coming up" action="All" onAction={() => router.push({ pathname: '/plan', params: { tab: 'Coursework' } })}>
        {upcoming.length ? (
          <Group>
            {upcoming.slice(0, 3).map((a) => {
              const m = moduleById(s, a.moduleId);
              const tone = dueTone(a.due);
              return (
                <ListItem
                  key={a.id}
                  title={a.title}
                  subtitle={`${m.name} · ${a.kind}`}
                  left={<ModuleDot color={m.color} />}
                  right={<Text style={[type.caption, { color: tone.color, fontWeight: '600' }]}>{relativeDay(a.due)}</Text>}
                  onPress={() => router.push(`/assignment/${a.id}`)}
                />
              );
            })}
          </Group>
        ) : (
          <Text style={[type.caption, { paddingHorizontal: space.xl }]}>No upcoming deadlines.</Text>
        )}
      </Section>

      {exam && (
        <Section title="Exam preparation">
          <Group>
            <ListItem
              title={exam.title}
              subtitle={`${fmtDate(exam.date)} · ${daysUntil(exam.date)} days to go`}
              left={<Ring value={examReadiness(exam) / 100} size={44} color={colors.lavenderInk} />}
              onPress={() => router.push(`/exam/${exam.id}`)}
            />
          </Group>
        </Section>
      )}

      <Section title="Quick actions">
        <Group>
          <ListItem title="Ask UniCircle AI" subtitle="Answers from your own lectures" left={<IconTile icon="sparkles" />} onPress={() => router.push('/ask')} />
          <ListItem title="Review flashcards" subtitle={`${cardsDue} due today`} left={<IconTile icon="layers" color={colors.blue} bg={colors.blueSoft} />} onPress={() => router.push('/study')} />
          <ListItem
            title="Money"
            subtitle={s.money.lines.length ? (moneyLeft >= 0 ? `${gbp(moneyLeft)} left for going out this week` : `${gbp(-moneyLeft)} over this week`) : 'Work out what you can spend'}
            left={<IconTile icon="wallet" color={colors.blue} bg={colors.blueSoft} />}
            onPress={() => router.push('/money')}
          />
          <ListItem title="Find flatmates" subtitle="Rooms and housemates matched to you" left={<IconTile icon="home" color={colors.warning} bg={colors.warningSoft} />} onPress={() => router.push('/flatmates')} />
          <ListItem title="What’s on campus" subtitle="Events, study spaces and societies" left={<IconTile icon="compass" color={colors.success} bg={colors.successSoft} />} onPress={() => router.push('/campus')} />
        </Group>
      </Section>
    </Screen>
  );
}
