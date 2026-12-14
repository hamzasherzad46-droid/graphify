import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Chip, Empty, FadeIn, IconButton, ModuleDot, PressableScale, ProgressBar, Ring, Row, Screen, Section, Tag } from '@/components/ui';
import { dueCards, examReadiness, moduleById, useApp } from '@/store';
import { aiMode } from '@/ai';
import { colors, radius, space, type } from '@/lib/theme';
import { daysUntil, fmtDate, fmtLength } from '@/lib/date';

const PROMPTS = ['Explain working memory simply', 'What is statistical power?', 'Quiz me'];

export default function Study() {
  const s = useApp();
  const [filter, setFilter] = useState<string>('all');
  const lectures = s.lectures.filter((l) => filter === 'all' || l.moduleId === filter);
  const exams = [...s.exams].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <Screen
      title="Study"
      subtitle="Lectures, revision & exam prep"
      right={<IconButton icon="add" tone="navy" label="Add lecture notes" onPress={() => router.push({ pathname: '/add', params: { type: 'lecture' } })} />}
    >
      <FadeIn style={{ paddingHorizontal: space.xl, flexDirection: 'row', gap: space.md }}>
        <Card tone="navy" onPress={() => router.push('/record')} style={{ flex: 1.25, padding: space.lg }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="mic" size={22} color={colors.white} />
          </View>
          <Text style={{ color: colors.white, fontSize: 17, fontWeight: '800', marginTop: space.lg }}>Record lecture</Text>
          <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13, marginTop: 2, lineHeight: 18 }}>Transcribe, summarise & highlight</Text>
        </Card>
        <Card tone="lavender" onPress={() => router.push('/ask')} style={{ flex: 1, padding: space.lg }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="sparkles" size={20} color={colors.lavenderInk} />
          </View>
          <Text style={{ color: colors.navy, fontSize: 17, fontWeight: '800', marginTop: space.lg }}>Ask AI</Text>
          <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 2, lineHeight: 18 }}>Answers from your lectures</Text>
        </Card>
      </FadeIn>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl, marginTop: space.md }}>
        {PROMPTS.map((p) => (
          <Chip key={p} label={p} icon="sparkles-outline" onPress={() => router.push({ pathname: '/ask', params: { q: p } })} />
        ))}
      </ScrollView>

      <Section title="Review" action={s.decks.length ? undefined : undefined}>
        {s.decks.length || s.quizzes.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.xl, paddingBottom: 6 }}>
            {s.decks.map((d) => {
              const due = dueCards(d);
              const m = moduleById(s, d.moduleId);
              const mastered = d.cards.filter((c) => c.box >= 3).length;
              return (
                <Card key={d.id} onPress={() => router.push(`/deck/${d.id}`)} style={{ width: 200 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Ionicons name="layers" size={20} color={m.color} />
                    {due > 0 ? <Tag label={`${due} due`} color={colors.white} bg={colors.blue} /> : <Tag label="Up to date" color={colors.success} bg={colors.successSoft} />}
                  </Row>
                  <Text style={[type.subheading, { marginTop: space.md }]} numberOfLines={1}>
                    {d.title}
                  </Text>
                  <Text style={[type.caption, { marginBottom: space.md }]}>Flashcards · {d.cards.length} cards</Text>
                  <ProgressBar value={d.cards.length ? mastered / d.cards.length : 0} color={m.color} />
                  <Text style={[type.caption, { fontSize: 12, marginTop: 6 }]}>{mastered} mastered</Text>
                </Card>
              );
            })}
            {s.quizzes.map((q) => {
              const last = q.attempts[q.attempts.length - 1];
              const m = moduleById(s, q.moduleId);
              return (
                <Card key={q.id} onPress={() => router.push(`/quiz/${q.id}`)} style={{ width: 200 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Ionicons name="help-buoy" size={20} color={m.color} />
                    <Tag label="Quiz" />
                  </Row>
                  <Text style={[type.subheading, { marginTop: space.md }]} numberOfLines={1}>
                    {q.title}
                  </Text>
                  <Text style={[type.caption, { marginBottom: space.md }]}>{q.questions.length} questions</Text>
                  <ProgressBar value={last ? last.score / last.total : 0} color={m.color} />
                  <Text style={[type.caption, { fontSize: 12, marginTop: 6 }]}>{last ? `Last score ${last.score}/${last.total}` : 'Not attempted'}</Text>
                </Card>
              );
            })}
          </ScrollView>
        ) : (
          <Empty icon="layers-outline" title="No study sets yet" body="Open any lecture and tap “Flashcards” or “Quiz” to generate them from your notes." />
        )}
      </Section>

      <Section title="Exam preparation" action="Add exam" onAction={() => router.push({ pathname: '/add', params: { type: 'exam' } })}>
        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          {exams.map((e) => (
            <Card key={e.id} onPress={() => router.push(`/exam/${e.id}`)}>
              <Row gap={space.lg}>
                <Ring value={examReadiness(e) / 100} size={60} color={moduleById(s, e.moduleId).color} />
                <View style={{ flex: 1 }}>
                  <Text style={type.subheading} numberOfLines={2}>
                    {e.title}
                  </Text>
                  <Text style={[type.caption, { marginTop: 2 }]}>
                    {fmtDate(e.date)} · {daysUntil(e.date) >= 0 ? `${daysUntil(e.date)} days` : 'Finished'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
              </Row>
            </Card>
          ))}
          {!exams.length && <Empty icon="school-outline" title="No exams added" body="Add an exam and its topics. UniCircle builds a revision plan around your weakest areas." />}
        </View>
      </Section>

      <Section title="Lectures">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl, marginBottom: space.md }}>
          <Chip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
          {s.modules.map((m) => (
            <Chip key={m.id} label={m.code} color={m.color} active={filter === m.id} onPress={() => setFilter(m.id)} />
          ))}
        </ScrollView>
        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          {lectures.map((l) => {
            const m = moduleById(s, l.moduleId);
            return (
              <PressableScale
                key={l.id}
                onPress={() => router.push(`/lecture/${l.id}`)}
                style={{
                  flexDirection: 'row',
                  gap: space.md,
                  alignItems: 'center',
                  backgroundColor: colors.surface,
                  borderRadius: radius.lg,
                  padding: space.md,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: m.color + '1A', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={l.audioUri ? 'mic' : 'document-text'} size={20} color={m.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong} numberOfLines={1}>
                    {l.title}
                  </Text>
                  <Row gap={6} style={{ marginTop: 2 }}>
                    <ModuleDot color={m.color} size={6} />
                    <Text style={type.caption}>
                      {m.code} · {fmtDate(l.date)}
                      {l.durationSec ? ` · ${fmtLength(l.durationSec)}` : ''}
                    </Text>
                  </Row>
                </View>
                {l.summary ? <Ionicons name="sparkles" size={16} color={colors.lavenderInk} /> : null}
              </PressableScale>
            );
          })}
          {!lectures.length && (
            <Empty
              icon="mic-outline"
              title="No lectures yet"
              body="Record a lecture or paste your notes to get a summary, key points and study tools."
              action="Record a lecture"
              onAction={() => router.push('/record')}
            />
          )}
        </View>
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.xl, fontSize: 12 }]}>
          {aiMode === 'cloud' ? 'AI by UniCircle Cloud' : 'On-device AI mode · works offline'}
        </Text>
      </Section>
    </Screen>
  );
}
