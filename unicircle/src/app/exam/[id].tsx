import { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Empty, FadeIn, PressableScale, Ring, Row, SheetHeader } from '@/components/ui';
import { actions, examReadiness, moduleById, useApp } from '@/store';
import { ai, AI_WORDS } from '@/ai';
import { mockStatus, mocksFor, percent } from '@/lib/mock';
import { colors, radius, space, type } from '@/lib/theme';
import { daysUntil, fmtDate, fmtTime, isSameDay, relativeDay } from '@/lib/date';
import { uid } from '@/lib/id';

const CONF = ['Not started', 'Shaky', 'Getting there', 'Confident'];
const CONF_COLOR = [colors.danger, colors.warning, colors.blue, colors.success];

export default function ExamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const exam = s.exams.find((e) => e.id === id);
  const [busy, setBusy] = useState(false);
  const [topic, setTopic] = useState('');

  if (!exam) return <Empty icon="school-outline" title="Exam not found" body="" />;
  const m = moduleById(s, exam.moduleId);
  const ready = examReadiness(exam);
  const byDay = new Map<string, typeof exam.plan>();
  for (const t of [...exam.plan].sort((a, b) => a.date.localeCompare(b.date))) {
    const k = t.date.slice(0, 10);
    byDay.set(k, [...(byDay.get(k) || []), t]);
  }
  const topicName = (tid: string) => exam.topics.find((t) => t.id === tid)?.name || 'Topic';
  // Practice sets drawn from this module's study tools.
  const decks = s.decks.filter((d) => d.moduleId === exam.moduleId);
  const quizzes = s.quizzes.filter((q) => q.moduleId === exam.moduleId);

  const rebuild = async () => {
    setBusy(true);
    const tasks = await ai.revisionPlan(exam);
    actions.updateExam(exam.id, (e) => ({ ...e, plan: tasks.map((t) => ({ ...t, id: uid('rt') })) }));
    setBusy(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Exam prep" onClose={() => router.back()} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 40 }}>
        <FadeIn>
          <Card tone="navy" style={{ padding: space.xl }}>
            <Text style={{ color: colors.lavender, fontWeight: '700', fontSize: 15 }}>{m.name}</Text>
            <Text style={{ color: colors.white, fontSize: 26, lineHeight: 31, fontWeight: '800', marginTop: 6, letterSpacing: -0.7 }}>{exam.title}</Text>
            {/* One fact per line, each with its own icon, instead of one long wrapped sentence. */}
            <View style={{ marginTop: space.lg, gap: 10 }}>
              {[
                { icon: 'calendar-outline' as const, text: `${fmtDate(exam.date)} · ${fmtTime(exam.date)}` },
                { icon: 'location-outline' as const, text: exam.room },
                { icon: 'document-text-outline' as const, text: exam.format },
              ]
                .filter((f) => f.text)
                .map((f) => (
                  <Row key={f.icon} gap={10} style={{ alignItems: 'flex-start' }}>
                    <Ionicons name={f.icon} size={17} color={colors.lavender} style={{ marginTop: 2 }} />
                    <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 15, lineHeight: 22, flex: 1 }}>{f.text}</Text>
                  </Row>
                ))}
            </View>
            <Row gap={space.lg} style={{ marginTop: space.xl, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.md, padding: space.lg }}>
              <Ring value={ready / 100} size={64} color={colors.lavender} dark />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.white, fontWeight: '700', fontSize: 18 }}>
                  {Math.max(0, daysUntil(exam.date))} {Math.max(0, daysUntil(exam.date)) === 1 ? 'day' : 'days'} to go
                </Text>
                <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 14, lineHeight: 20, marginTop: 2 }}>
                  {ready}% ready{ready < 40 ? ' · a little each day adds up' : ready < 75 ? ' · good progress' : ' · nearly there'}
                </Text>
              </View>
            </Row>
          </Card>
        </FadeIn>

        <Text style={[type.heading, { marginTop: space.xxl }]}>Topics & confidence</Text>
        <Text style={[type.caption, { marginTop: 6, marginBottom: space.lg }]}>Tap a topic to update how you feel. Weaker topics get more revision sessions.</Text>
        <Card style={{ paddingVertical: space.sm }}>
          {exam.topics.map((t, i) => (
            <PressableScale
              key={t.id}
              onPress={() => actions.updateExam(exam.id, (e) => ({ ...e, topics: e.topics.map((x) => (x.id === t.id ? { ...x, confidence: (x.confidence + 1) % 4 } : x)) }))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 18, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}
            >
              <Text style={[type.bodyStrong, { flex: 1 }]}>{t.name}</Text>
              {/* Label above its meter, so the topic name keeps most of the row. */}
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={[type.caption, { color: CONF_COLOR[t.confidence], fontWeight: '700' }]}>{CONF[t.confidence]}</Text>
                <Row gap={4}>
                  {[0, 1, 2].map((k) => (
                    <View key={k} style={{ width: 20, height: 6, borderRadius: 3, backgroundColor: k < t.confidence ? CONF_COLOR[t.confidence] : colors.surfaceAlt }} />
                  ))}
                </Row>
              </View>
            </PressableScale>
          ))}
          <TextInput
            value={topic}
            onChangeText={setTopic}
            placeholder="+ Add topic"
            placeholderTextColor={colors.textFaint}
            style={{ height: 52, color: colors.text, fontSize: 16, borderTopWidth: 1, borderTopColor: colors.border }}
            onSubmitEditing={() => {
              if (!topic.trim()) return;
              actions.updateExam(exam.id, (e) => ({ ...e, topics: [...e.topics, { id: uid('t'), name: topic.trim(), confidence: 0 }] }));
              setTopic('');
            }}
          />
        </Card>

        <Row style={{ justifyContent: 'space-between', marginTop: space.xxl, marginBottom: space.lg }}>
          <Text style={type.heading}>Revision plan</Text>
          <Button label="Rebuild" icon="sparkles" small variant="secondary" loading={busy} onPress={rebuild} />
        </Row>
        {[...byDay.entries()].slice(0, 10).map(([day, tasks]) => (
          <View key={day} style={{ marginBottom: space.lg }}>
            <Text style={[type.micro, { marginBottom: 8, color: isSameDay(new Date(day), new Date()) ? colors.blue : colors.textFaint }]}>
              {relativeDay(tasks[0].date)} · {fmtDate(tasks[0].date)}
            </Text>
            <Card style={{ paddingVertical: space.xs }}>
              {tasks.map((t, i) => (
                <PressableScale
                  key={t.id}
                  onPress={() => actions.toggleRevisionTask(exam.id, t.id)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}
                >
                  <Ionicons name={t.done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={t.done ? colors.success : colors.textFaint} />
                  <View style={{ flex: 1 }}>
                    <Text style={[type.bodyStrong, t.done && { color: colors.textMuted, textDecorationLine: 'line-through' }]}>{topicName(t.topicId)}</Text>
                    <Text style={[type.caption, { marginTop: 2 }]}>{t.task}</Text>
                  </View>
                </PressableScale>
              ))}
            </Card>
          </View>
        ))}
        {!exam.plan.length && <Empty flush icon="calendar-outline" title="No plan yet" body="Add topics, then tap Rebuild to create a day-by-day plan." />}

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.lg }]}>Practise</Text>
        <View style={{ gap: space.md }}>
          {decks.map((d) => (
            <Card key={d.id} onPress={() => router.push(`/deck/${d.id}`)} style={{ padding: space.lg }}>
              <Row gap={space.md}>
                <Ionicons name="layers" size={20} color={m.color} />
                <Text style={[type.bodyStrong, { flex: 1 }]}>{d.title}</Text>
                <Text style={type.caption}>{d.cards.length} cards</Text>
              </Row>
            </Card>
          ))}
          {quizzes.map((q) => (
            <Card key={q.id} onPress={() => router.push(`/quiz/${q.id}`)} style={{ padding: space.lg }}>
              <Row gap={space.md}>
                <Ionicons name="help-buoy" size={20} color={m.color} />
                <Text style={[type.bodyStrong, { flex: 1 }]}>{q.title}</Text>
                <Text style={type.caption}>{q.questions.length} questions</Text>
              </Row>
            </Card>
          ))}
          {mocksFor(s, exam.moduleId).slice(0, 3).map((x) => {
            const st = mockStatus(x);
            return (
              <Card key={x.id} onPress={() => router.push(`/mock/${x.id}` as never)} style={{ padding: space.lg }}>
                <Row gap={space.md}>
                  <Ionicons name="document-text" size={20} color={m.color} />
                  <Text style={[type.bodyStrong, { flex: 1 }]} numberOfLines={1}>
                    Mock exam · {x.minutes} min
                  </Text>
                  <Text style={type.caption}>{st === 'done' ? `${percent(x)}%` : st === 'running' ? 'In progress' : st === 'marking' ? 'Marking…' : 'Not started'}</Text>
                </Row>
              </Card>
            );
          })}
          <Card onPress={() => router.push({ pathname: '/mock/new', params: { moduleId: exam.moduleId, examId: exam.id } } as never)} style={{ padding: space.lg }}>
            <Row gap={space.md}>
              <Ionicons name="timer-outline" size={20} color={m.color} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>Sit a timed mock exam</Text>
                <Text style={[type.caption, { marginTop: 2 }]}>Made from your lecture notes, then marked</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Row>
          </Card>
          <Card
            tone="lavender"
            onPress={() =>
              router.push({
                pathname: '/ask',
                params: { q: `Give me a practice exam question on ${[...exam.topics].sort((a, b) => a.confidence - b.confidence)[0]?.name || m.name}` },
              })
            }
            style={{ padding: space.lg }}
          >
            <Row gap={space.md}>
              <Ionicons name="sparkles" size={20} color={colors.lavenderInk} />
              <Text style={[type.bodyStrong, { flex: 1 }]}>{AI_WORDS.examPractice}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.lavenderInk} />
            </Row>
          </Card>
        </View>
      </ScrollView>
    </View>
  );
}
