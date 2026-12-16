import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Chip, Empty, FadeIn, Group, HeroEyebrow, HeroText, HeroTitle, IconButton, IconTile, ListItem, Ring, Row, Screen, Section, Tile } from '@/components/ui';
import { PathBars, Stepper } from '@/components/study-path';
import { dueCards, examReadiness, moduleById, useApp } from '@/store';
import { aiMode } from '@/ai';
import { continueLecture, journey, nextAction, useStudyStep, type Step } from '@/lib/study';
import { colors, space, type } from '@/lib/theme';
import { daysUntil, fmtDate, relativeDay } from '@/lib/date';

/** The path every lecture follows, shown empty before the first one. */
const EMPTY_PATH: Step[] = [
  { key: 'notes', label: 'Record', done: false, detail: '' },
  { key: 'summary', label: 'Summary', done: false, detail: '' },
  { key: 'cards', label: 'Cards', done: false, detail: '' },
  { key: 'quiz', label: 'Quiz', done: false, detail: '' },
];

export default function Study() {
  const s = useApp();
  const [filter, setFilter] = useState<string>('all');
  const step = useStudyStep();
  const lectures = [...s.lectures].filter((l) => filter === 'all' || l.moduleId === filter).sort((a, b) => b.date.localeCompare(a.date));
  const exams = [...s.exams].sort((a, b) => a.date.localeCompare(b.date));
  const carryOn = continueLecture(s);
  const totalDue = s.decks.reduce((a, d) => a + dueCards(d), 0);
  const mostDue = [...s.decks].sort((a, b) => dueCards(b) - dueCards(a))[0];

  return (
    <Screen title="Study" right={<IconButton icon="add" label="Add lecture notes" onPress={() => router.push({ pathname: '/add', params: { type: 'lecture' } })} />}>
      {/* One place to carry on from: the lecture you're part-way through, and its next step. */}
      <View style={{ paddingHorizontal: space.xl }}>
        {carryOn ? (
          <Card tone="navy" style={{ padding: space.xl }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <HeroEyebrow style={{ flexShrink: 1 }}>Carry on studying</HeroEyebrow>
              <Pressable onPress={() => router.push(`/lecture/${carryOn.lecture.id}`)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Open lecture">
                <Row gap={2}>
                  <Text style={{ color: colors.white, fontSize: 14, fontWeight: '700' }}>Open</Text>
                  <Ionicons name="chevron-forward" size={15} color={colors.white} />
                </Row>
              </Pressable>
            </Row>
            <HeroTitle>{carryOn.lecture.title}</HeroTitle>
            <HeroText lines={1}>
              {moduleById(s, carryOn.lecture.moduleId).name} · {relativeDay(carryOn.lecture.date)}
            </HeroText>
            <View style={{ marginTop: space.xl }}>
              <Stepper steps={carryOn.j.steps} dark details={false} />
            </View>
            <Button
              label={step.busy === carryOn.lecture.id ? 'Getting it ready…' : nextAction(carryOn.j).label}
              icon={nextAction(carryOn.j).icon as never}
              variant="accent"
              small
              loading={step.busy === carryOn.lecture.id}
              onPress={() => step.run(carryOn.lecture.id)}
              style={{ alignSelf: 'flex-start', marginTop: space.xl }}
            />
          </Card>
        ) : s.lectures.length ? (
          <Card tone="navy" style={{ padding: space.xl }}>
            <HeroEyebrow>{totalDue ? `${totalDue} ${totalDue === 1 ? 'card' : 'cards'} due` : 'All caught up'}</HeroEyebrow>
            <HeroTitle>{totalDue ? 'A few minutes of flashcards keeps it all fresh' : 'Every lecture’s study path is done'}</HeroTitle>
            <HeroText>{totalDue ? 'Cards come back just before you’d forget them.' : 'Record your next lecture and it’ll be ready to study straight away.'}</HeroText>
            <Button
              label={totalDue && mostDue ? 'Review flashcards' : 'Record a lecture'}
              icon={totalDue ? 'layers' : 'mic'}
              variant="accent"
              small
              onPress={() => (totalDue && mostDue ? router.push(`/deck/${mostDue.id}`) : router.push('/record'))}
              style={{ alignSelf: 'flex-start', marginTop: space.xl }}
            />
          </Card>
        ) : (
          <Card tone="navy" style={{ padding: space.xl }}>
            <HeroEyebrow>From lecture to revision in one go</HeroEyebrow>
            <HeroTitle>Record a lecture. Get a summary, flashcards and a quiz.</HeroTitle>
            <View style={{ marginTop: space.xl }}>
              <Stepper steps={EMPTY_PATH} dark details={false} />
            </View>
            <Button label="Record a lecture" icon="mic" variant="accent" small onPress={() => router.push('/record')} style={{ alignSelf: 'flex-start', marginTop: space.xl }} />
          </Card>
        )}
      </View>

      {/* Side by side, or one above the other on the narrowest phones. */}
      <Row gap={space.md} style={{ paddingHorizontal: space.xl, marginTop: space.md, flexWrap: 'wrap' }}>
        <Tile icon="mic-outline" title="Record lecture" body="Live transcript" onPress={() => router.push('/record')} />
        <Tile icon="sparkles-outline" title="Ask AI" body="Your study tutor" tone="lavender" onPress={() => router.push('/ask')} />
      </Row>

      <Section title="Lectures" action="Add notes" onAction={() => router.push({ pathname: '/add', params: { type: 'lecture' } })}>
        {s.modules.length > 1 && s.lectures.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl, marginBottom: space.lg }}>
            <Chip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
            {s.modules.map((m) => (
              <Chip key={m.id} label={m.name} active={filter === m.id} onPress={() => setFilter(m.id)} />
            ))}
          </ScrollView>
        )}
        {lectures.length ? (
          <Group>
            {lectures.map((l) => {
              const m = moduleById(s, l.moduleId);
              const j = journey(s, l);
              return (
                <ListItem
                  key={l.id}
                  title={l.title}
                  subtitle={`${m.name} · ${fmtDate(l.date)}`}
                  left={<IconTile icon={l.audioUri ? 'mic-outline' : 'document-text-outline'} color={m.color} bg={m.color + '1A'} />}
                  below={<PathBars steps={j.steps} />}
                  onPress={() => router.push(`/lecture/${l.id}`)}
                />
              );
            })}
          </Group>
        ) : (
          <Empty
            icon="mic-outline"
            title={s.lectures.length ? 'No lectures for this module' : 'No lectures yet'}
            body="Record a lecture or paste your notes, and you’ll get a summary, flashcards and a quiz."
            action="Record a lecture"
            onAction={() => router.push('/record')}
          />
        )}
      </Section>

      <Section title="Flashcards & quizzes">
        {s.decks.length || s.quizzes.length ? (
          <Group>
            {s.decks.map((d) => {
              const due = dueCards(d);
              const m = moduleById(s, d.moduleId);
              return (
                <ListItem
                  key={d.id}
                  title={d.title}
                  subtitle={`Flashcards · ${d.cards.length} cards`}
                  left={<IconTile icon="layers-outline" color={m.color} bg={m.color + '1A'} />}
                  right={due > 0 ? <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>{due} due</Text> : null}
                  onPress={() => router.push(`/deck/${d.id}`)}
                />
              );
            })}
            {s.quizzes.map((q) => {
              const last = q.attempts[q.attempts.length - 1];
              const m = moduleById(s, q.moduleId);
              return (
                <ListItem
                  key={q.id}
                  title={q.title}
                  subtitle={`Quiz · ${q.questions.length} questions${last ? ` · last ${last.score}/${last.total}` : ''}`}
                  left={<IconTile icon="help-buoy-outline" color={m.color} bg={m.color + '1A'} />}
                  onPress={() => router.push(`/quiz/${q.id}`)}
                />
              );
            })}
          </Group>
        ) : (
          <Empty icon="layers-outline" title="No flashcards or quizzes yet" body="They’re made for you from each lecture you record or add." />
        )}
      </Section>

      <Section title="Exams" action="Add" onAction={() => router.push({ pathname: '/add', params: { type: 'exam' } })}>
        {exams.length ? (
          <Group>
            {exams.map((e) => (
              <ListItem
                key={e.id}
                title={e.title}
                subtitle={`${fmtDate(e.date)} · ${daysUntil(e.date) >= 0 ? `${daysUntil(e.date)} days to go` : 'Finished'}`}
                left={<Ring value={examReadiness(e) / 100} size={44} color={moduleById(s, e.moduleId).color} />}
                onPress={() => router.push(`/exam/${e.id}`)}
              />
            ))}
          </Group>
        ) : (
          <Empty icon="school-outline" title="No exams added" body="Add an exam and its topics to get a revision plan." action="Add an exam" onAction={() => router.push({ pathname: '/add', params: { type: 'exam' } })} />
        )}
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.xl }]}>{aiMode === 'cloud' ? 'AI by UniCircle Cloud' : 'On-device AI · works offline'}</Text>
      </Section>
    </Screen>
  );
}
