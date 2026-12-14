import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Card, Empty, FadeIn, IconButton, PressableScale, Ring, Row, Screen, Section } from '@/components/ui';
import { AssignmentCard, ClassRow } from '@/components/items';
import { dueCards, examReadiness, moduleById, personById, sessionsOn, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { daysUntil, DAY_NAMES, fmtDate, greeting, minutesOf, timeAgo, weekday } from '@/lib/date';

export default function Today() {
  const s = useApp();
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const today = sessionsOn(s, now);
  const next = today.find((c) => minutesOf(c.end) > mins);
  const upcoming = s.assignments.filter((a) => !a.submitted && daysUntil(a.due) >= 0).sort((a, b) => a.due.localeCompare(b.due));
  const cardsDue = s.decks.reduce((a, d) => a + dueCards(d), 0);
  const exam = [...s.exams].filter((e) => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  const unread = s.threads.filter((t) => t.unread > 0);
  const friendPost = s.posts.find((p) => p.authorId !== 'me');
  const nextEvent = [...s.events].filter((e) => daysUntil(e.date) >= 0).sort((a, b) => Number(b.going) - Number(a.going) || a.date.localeCompare(b.date))[0];
  const first = s.profile.name.split(' ')[0];

  let nextLabel = '';
  if (next) {
    const startsIn = minutesOf(next.start) - mins;
    nextLabel = startsIn <= 0 ? 'Happening now' : startsIn < 60 ? `Starts in ${startsIn} min` : `Starts at ${next.start}`;
  }

  return (
    <Screen
      subtitle={`${DAY_NAMES[weekday(now)]}, ${fmtDate(now).split(' ').slice(1).join(' ')}`}
      title={`${greeting(now)}${first ? `, ${first}` : ''}`}
      right={
        <Row>
          <IconButton icon="sparkles" tone="navy" label="Ask UniCircle AI" onPress={() => router.push('/ask')} />
          <PressableScale onPress={() => router.push('/profile')} accessibilityLabel="Profile">
            <Avatar name={s.profile.name || 'You'} color={colors.lavenderInk} size={40} />
          </PressableScale>
        </Row>
      }
    >
      {/* Hero: what's next */}
      <FadeIn style={{ paddingHorizontal: space.xl }}>
        {next ? (
          <Card tone="navy" onPress={() => router.push('/plan')} style={{ padding: space.xl }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={6}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.blue }} />
                <Text style={{ color: colors.lavender, fontWeight: '700', fontSize: 13 }}>{nextLabel}</Text>
              </Row>
              <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: '600' }}>
                {next.start}–{next.end}
              </Text>
            </Row>
            <Text style={{ color: colors.white, fontSize: 24, fontWeight: '800', letterSpacing: -0.5, marginTop: space.md }}>{next.title}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 14, marginTop: 4 }}>
              {moduleById(s, next.moduleId).name} · {next.kind}
            </Text>
            <Row style={{ marginTop: space.lg, justifyContent: 'space-between' }}>
              <Row gap={6} style={{ backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill }}>
                <Ionicons name="location" size={14} color={colors.lavender} />
                <Text style={{ color: colors.white, fontSize: 13, fontWeight: '600' }}>{next.room}</Text>
              </Row>
              <PressableScale
                onPress={() => router.push({ pathname: '/record', params: { moduleId: next.moduleId, title: next.title } })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.white, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill }}
              >
                <Ionicons name="mic" size={14} color={colors.navy} />
                <Text style={{ color: colors.navy, fontWeight: '800', fontSize: 13 }}>Record</Text>
              </PressableScale>
            </Row>
          </Card>
        ) : (
          <Card tone="navy" style={{ padding: space.xl }}>
            <Text style={{ color: colors.lavender, fontWeight: '700', fontSize: 13 }}>{today.length ? 'Classes done for today' : 'No classes today'}</Text>
            <Text style={{ color: colors.white, fontSize: 22, fontWeight: '800', letterSpacing: -0.5, marginTop: space.sm }}>
              {upcoming[0] ? `Good time to make progress on “${upcoming[0].title.slice(0, 48)}${upcoming[0].title.length > 48 ? '…' : ''}”` : 'Enjoy the breathing room.'}
            </Text>
            {cardsDue > 0 && <Text style={{ color: 'rgba(255,255,255,0.65)', marginTop: space.sm }}>{cardsDue} flashcards are ready for review.</Text>}
          </Card>
        )}
      </FadeIn>

      {/* Quick stats */}
      <FadeIn delay={80} style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.xl, marginTop: space.md }}>
        <Card style={{ flex: 1, padding: space.md }} onPress={() => router.push('/study')}>
          <Ionicons name="layers" size={18} color={colors.lavenderInk} />
          <Text style={[type.title, { marginTop: 6 }]}>{cardsDue}</Text>
          <Text style={type.caption}>cards to review</Text>
        </Card>
        <Card style={{ flex: 1, padding: space.md }} onPress={() => router.push('/plan')}>
          <Ionicons name="document-text" size={18} color={colors.blue} />
          <Text style={[type.title, { marginTop: 6 }]}>{upcoming.filter((a) => daysUntil(a.due) <= 7).length}</Text>
          <Text style={type.caption}>due this week</Text>
        </Card>
        <Card style={{ flex: 1, padding: space.md }}>
          <Ionicons name="flame" size={18} color={colors.warning} />
          <Text style={[type.title, { marginTop: 6 }]}>{s.studyStreak}</Text>
          <Text style={type.caption}>day streak</Text>
        </Card>
      </FadeIn>

      <Section title="Today’s classes" action="Full week" onAction={() => router.push('/plan')}>
        <View style={{ paddingHorizontal: space.xl, gap: space.sm }}>
          {today.length ? (
            today.map((c) => <ClassRow key={c.id} s={c} now={now} />)
          ) : (
            <Empty
              icon="cafe-outline"
              title="Nothing timetabled"
              body="Sync your university calendar in Plan to see classes here."
              action="Sync timetable"
              onAction={() => router.push('/plan')}
            />
          )}
        </View>
      </Section>

      <Section title="Due soon" action="All coursework" onAction={() => router.push({ pathname: '/plan', params: { tab: 'Coursework' } })}>
        {upcoming.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.xl, gap: space.md, paddingBottom: 6 }}>
            {upcoming.slice(0, 5).map((a) => (
              <AssignmentCard key={a.id} a={a} compact />
            ))}
          </ScrollView>
        ) : (
          <Empty icon="checkmark-done-outline" title="All clear" body="No upcoming deadlines. Add coursework from Plan." />
        )}
      </Section>

      {exam && (
        <Section title="Exam prep">
          <View style={{ paddingHorizontal: space.xl }}>
            <Card tone="lavender" onPress={() => router.push(`/exam/${exam.id}`)}>
              <Row gap={space.lg}>
                <Ring value={examReadiness(exam) / 100} size={68} color={colors.lavenderInk} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.caption, { color: colors.lavenderInk, fontWeight: '700' }]}>{daysUntil(exam.date)} days to go</Text>
                  <Text style={[type.subheading, { marginTop: 2 }]} numberOfLines={2}>
                    {exam.title}
                  </Text>
                  <Text style={[type.caption, { marginTop: 4 }]}>{exam.plan.filter((t) => !t.done && daysUntil(t.date) <= 0).length || 'No'} revision task(s) for today</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.lavenderInk} />
              </Row>
            </Card>
          </View>
        </Section>
      )}

      <Section title="Your circle" action="Open" onAction={() => router.push('/circle')}>
        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          {unread.map((t) => {
            const p = personById(s, t.participantIds[0]);
            const last = t.messages[t.messages.length - 1];
            return (
              <Card key={t.id} onPress={() => router.push(`/chat/${t.id}`)} style={{ padding: space.md }}>
                <Row gap={space.md}>
                  <Avatar name={t.title || p.name} color={p.color} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong}>{t.title || p.name}</Text>
                    <Text style={type.caption} numberOfLines={1}>
                      {last?.text}
                    </Text>
                  </View>
                  <View style={{ backgroundColor: colors.blue, minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                    <Text style={{ color: colors.white, fontSize: 12, fontWeight: '800' }}>{t.unread}</Text>
                  </View>
                </Row>
              </Card>
            );
          })}
          {friendPost && (
            <Card onPress={() => router.push('/circle')} style={{ padding: space.md }}>
              <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
                <Avatar name={personById(s, friendPost.authorId).name} color={personById(s, friendPost.authorId).color} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>
                    {personById(s, friendPost.authorId).name} <Text style={type.caption}>· {timeAgo(friendPost.at)}</Text>
                  </Text>
                  <Text style={[type.body, { fontSize: 14 }]} numberOfLines={2}>
                    {friendPost.text}
                  </Text>
                </View>
              </Row>
            </Card>
          )}
        </View>
      </Section>

      {nextEvent && (
        <Section title="On campus" action="Explore" onAction={() => router.push('/campus')}>
          <View style={{ paddingHorizontal: space.xl }}>
            <Card onPress={() => router.push('/campus')}>
              <Row gap={space.md}>
                <View style={{ width: 52, height: 56, borderRadius: radius.md, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.blue, fontSize: 11, fontWeight: '800' }}>{fmtDate(nextEvent.date).split(' ')[0].toUpperCase()}</Text>
                  <Text style={{ color: colors.navy, fontSize: 20, fontWeight: '800' }}>{new Date(nextEvent.date).getDate()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong} numberOfLines={1}>
                    {nextEvent.title}
                  </Text>
                  <Text style={type.caption} numberOfLines={1}>
                    {nextEvent.place}
                  </Text>
                  {nextEvent.going && <Text style={[type.caption, { color: colors.success, fontWeight: '700', marginTop: 2 }]}>You’re going</Text>}
                </View>
              </Row>
            </Card>
          </View>
        </Section>
      )}
    </Screen>
  );
}
