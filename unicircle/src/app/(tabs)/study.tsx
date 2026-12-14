import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Chip, Empty, FadeIn, Group, IconButton, IconTile, ListItem, Ring, Row, Screen, Section } from '@/components/ui';
import { dueCards, examReadiness, moduleById, useApp } from '@/store';
import { aiMode } from '@/ai';
import { colors, space, type } from '@/lib/theme';
import { daysUntil, fmtDate, fmtLength } from '@/lib/date';

export default function Study() {
  const s = useApp();
  const [filter, setFilter] = useState<string>('all');
  const lectures = s.lectures.filter((l) => filter === 'all' || l.moduleId === filter);
  const exams = [...s.exams].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <Screen title="Study" right={<IconButton icon="add" label="Add lecture notes" onPress={() => router.push({ pathname: '/add', params: { type: 'lecture' } })} />}>
      <FadeIn style={{ paddingHorizontal: space.xl, flexDirection: 'row', gap: space.md }}>
        <Card tone="navy" onPress={() => router.push('/record')} style={{ flex: 1, padding: space.xl }}>
          <Ionicons name="mic-outline" size={22} color={colors.lavender} />
          <Text style={{ color: colors.white, fontSize: 16, fontWeight: '600', marginTop: space.xl }}>Record lecture</Text>
          <Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 13, marginTop: 4 }}>Transcribe & summarise</Text>
        </Card>
        <Card tone="lavender" onPress={() => router.push('/ask')} style={{ flex: 1, padding: space.xl }}>
          <Ionicons name="sparkles-outline" size={22} color={colors.lavenderInk} />
          <Text style={{ color: colors.navy, fontSize: 16, fontWeight: '600', marginTop: space.xl }}>Ask AI</Text>
          <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 4 }}>From your lectures</Text>
        </Card>
      </FadeIn>

      <Section title="Review">
        {s.decks.length || s.quizzes.length ? (
          <Group>
            {s.decks.map((d) => {
              const due = dueCards(d);
              const m = moduleById(s, d.moduleId);
              return (
                <ListItem
                  key={d.id}
                  title={d.title}
                  subtitle={`Flashcards · ${d.cards.length} cards · ${d.cards.filter((c) => c.box >= 3).length} mastered`}
                  left={<IconTile icon="layers-outline" color={m.color} bg={m.color + '14'} />}
                  right={due > 0 ? <Text style={[type.caption, { color: colors.blue, fontWeight: '600' }]}>{due} due</Text> : null}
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
                  left={<IconTile icon="help-circle-outline" color={m.color} bg={m.color + '14'} />}
                  onPress={() => router.push(`/quiz/${q.id}`)}
                />
              );
            })}
          </Group>
        ) : (
          <Empty icon="layers-outline" title="No study sets yet" body="Open a lecture and generate flashcards or a quiz from it." />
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
          <Empty icon="school-outline" title="No exams added" body="Add an exam and its topics to get a revision plan." />
        )}
      </Section>

      <Section title="Lectures">
        {s.modules.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl, marginBottom: space.lg }}>
            <Chip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
            {s.modules.map((m) => (
              <Chip key={m.id} label={m.code} active={filter === m.id} onPress={() => setFilter(m.id)} />
            ))}
          </ScrollView>
        )}
        {lectures.length ? (
          <Group>
            {lectures.map((l) => {
              const m = moduleById(s, l.moduleId);
              return (
                <ListItem
                  key={l.id}
                  title={l.title}
                  subtitle={`${m.code} · ${fmtDate(l.date)}${l.durationSec ? ` · ${fmtLength(l.durationSec)}` : ''}`}
                  left={<IconTile icon={l.audioUri ? 'mic-outline' : 'document-text-outline'} color={m.color} bg={m.color + '14'} />}
                  onPress={() => router.push(`/lecture/${l.id}`)}
                />
              );
            })}
          </Group>
        ) : (
          <Empty icon="mic-outline" title="No lectures yet" body="Record a lecture or paste your notes to get started." action="Record a lecture" onAction={() => router.push('/record')} />
        )}
        <Row style={{ justifyContent: 'center', marginTop: space.xl }}>
          <Text style={[type.caption, { fontSize: 12 }]}>{aiMode === 'cloud' ? 'AI by UniCircle Cloud' : 'On-device AI · works offline'}</Text>
        </Row>
      </Section>
    </Screen>
  );
}
