import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, Empty, Group, IconButton, IconTile, ListItem, Ring, Row, Screen, Section } from '@/components/ui';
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
      {/* One place to carry on from: the lecture you're part-way through, and its next step.
          Laid open on the page rather than in a panel, so Study doesn't look like Today or Money. */}
      <View style={{ paddingHorizontal: space.xl }}>
        {carryOn ? (
          <>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={[type.micro, { color: colors.lavenderInk, flexShrink: 1 }]} numberOfLines={1}>
                Carry on studying
              </Text>
              <Pressable onPress={() => router.push(`/lecture/${carryOn.lecture.id}`)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Open lecture">
                <Row gap={2}>
                  <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Open</Text>
                  <Ionicons name="chevron-forward" size={15} color={colors.blue} />
                </Row>
              </Pressable>
            </Row>
            <Text style={[type.title, { marginTop: space.sm }]} numberOfLines={3}>
              {carryOn.lecture.title}
            </Text>
            <Text style={[type.caption, { marginTop: 6 }]} numberOfLines={1}>
              {moduleById(s, carryOn.lecture.moduleId).name} · {relativeDay(carryOn.lecture.date)}
            </Text>
            <View style={{ marginTop: space.xl }}>
              <Stepper steps={carryOn.j.steps} details={false} />
            </View>
            <Button
              label={step.busy === carryOn.lecture.id ? 'Getting it ready…' : nextAction(carryOn.j).label}
              icon={nextAction(carryOn.j).icon as never}
              variant="accent"
              loading={step.busy === carryOn.lecture.id}
              onPress={() => step.run(carryOn.lecture.id)}
              style={{ marginTop: space.xl }}
            />
          </>
        ) : s.lectures.length ? (
          <>
            <Text style={[type.micro, { color: colors.lavenderInk }]}>{totalDue ? `${totalDue} ${totalDue === 1 ? 'card' : 'cards'} due` : 'All caught up'}</Text>
            <Text style={[type.title, { marginTop: space.sm }]}>{totalDue ? 'A few minutes of flashcards keeps it all fresh' : 'Every lecture’s study path is done'}</Text>
            <Text style={[type.caption, { marginTop: 6 }]}>{totalDue ? 'Cards come back just before you’d forget them.' : 'Record your next lecture and it’ll be ready to study straight away.'}</Text>
            <Button
              label={totalDue && mostDue ? 'Review flashcards' : 'Record a lecture'}
              icon={totalDue ? 'layers' : 'mic'}
              variant="accent"
              onPress={() => (totalDue && mostDue ? router.push(`/deck/${mostDue.id}`) : router.push('/record'))}
              style={{ marginTop: space.xl }}
            />
          </>
        ) : (
          <>
            <Text style={[type.micro, { color: colors.lavenderInk }]}>From lecture to revision in one go</Text>
            <Text style={[type.title, { marginTop: space.sm }]}>Record a lecture. Get a summary, flashcards and a quiz.</Text>
            <View style={{ marginTop: space.xl }}>
              <Stepper steps={EMPTY_PATH} details={false} />
            </View>
            <Button label="Record a lecture" icon="mic" variant="accent" onPress={() => router.push('/record')} style={{ marginTop: space.xl }} />
          </>
        )}
        {/* Two quiet shortcuts rather than two more cards. */}
        <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
          {carryOn || s.lectures.length ? <Chip icon="mic-outline" label="Record lecture" onPress={() => router.push('/record')} /> : null}
          <Chip icon="sparkles-outline" label="Ask AI" onPress={() => router.push('/ask')} />
        </Row>
      </View>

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
                  eyebrow={due > 0 ? `${due} ${due === 1 ? 'card' : 'cards'} due` : undefined}
                  eyebrowColor={colors.blue}
                  title={d.title}
                  subtitle={`Flashcards · ${d.cards.length} cards`}
                  left={<IconTile icon="layers-outline" color={m.color} bg={m.color + '1A'} />}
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
