import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Empty, IconName, FadeIn, IconButton, PressableScale, Row, Segmented, SheetHeader, Tag } from '@/components/ui';
import { actions, moduleById, useApp } from '@/store';
import { ai } from '@/ai';
import { splitSentences } from '@/ai/local';
import { colors, radius, space, type } from '@/lib/theme';
import { fmtDate, fmtLength } from '@/lib/date';
import { uid } from '@/lib/id';

export default function LectureScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const lecture = s.lectures.find((l) => l.id === id);
  const [tab, setTab] = useState<'Summary' | 'Transcript'>('Summary');
  const [busy, setBusy] = useState<null | 'summary' | 'cards' | 'quiz'>(null);

  if (!lecture) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title="Lecture" onClose={() => router.back()} closeIcon="chevron-back" />
        <Empty icon="alert-circle-outline" title="Lecture not found" body="It may have been deleted." />
      </View>
    );
  }
  const m = moduleById(s, lecture.moduleId);
  const sum = lecture.summary;
  const deck = s.decks.find((d) => d.lectureId === lecture.id);
  const quiz = s.quizzes.find((q) => q.lectureId === lecture.id);
  const material = [lecture.transcript, ...lecture.highlights].join(' ');

  const summarise = async () => {
    setBusy('summary');
    const summary = await ai.summarise(lecture.transcript, lecture.title);
    actions.updateLecture(lecture.id, (l) => ({ ...l, summary }));
    setBusy(null);
  };
  const makeCards = async () => {
    if (deck) return router.push(`/deck/${deck.id}`);
    setBusy('cards');
    const cards = await ai.flashcards(material);
    const deckId = actions.addDeck({ moduleId: lecture.moduleId, title: lecture.title, lectureId: lecture.id, cards: cards.map((c) => ({ ...c, id: uid('fc') })) });
    setBusy(null);
    router.push(`/deck/${deckId}`);
  };
  const makeQuiz = async () => {
    if (quiz) return router.push(`/quiz/${quiz.id}`);
    setBusy('quiz');
    const questions = await ai.quiz(material);
    const quizId = actions.addQuiz({
      moduleId: lecture.moduleId,
      title: lecture.title,
      lectureId: lecture.id,
      questions: questions.map((q) => ({ ...q, id: uid('q') })),
      attempts: [],
    });
    setBusy(null);
    router.push(`/quiz/${quizId}`);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader
        title={m.code}
        onClose={() => router.back()}
        closeIcon="chevron-back"
        right={
          <IconButton
            icon="trash-outline"
            size={38}
            label="Delete lecture"
            onPress={() => {
              actions.removeLecture(lecture.id);
              router.back();
            }}
          />
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <FadeIn style={{ paddingHorizontal: space.xl }}>
          <Row gap={6}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: m.color }} />
            <Text style={[type.caption, { color: m.color, fontWeight: '700' }]}>{m.name}</Text>
          </Row>
          <Text style={[type.title, { marginTop: 6 }]}>{lecture.title}</Text>
          <Text style={[type.caption, { marginTop: 4 }]}>
            {fmtDate(lecture.date)}
            {lecture.durationSec ? ` · ${fmtLength(lecture.durationSec)} recorded` : ''} · {splitSentences(lecture.transcript).length} sentences
          </Text>
        </FadeIn>

        <Row gap={space.sm} style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          <ToolButton icon="layers" label={deck ? 'Flashcards' : 'Make cards'} loading={busy === 'cards'} onPress={makeCards} />
          <ToolButton icon="help-buoy" label={quiz ? 'Quiz' : 'Make quiz'} loading={busy === 'quiz'} onPress={makeQuiz} />
          <ToolButton icon="sparkles" label="Ask AI" onPress={() => router.push({ pathname: '/ask', params: { lectureId: lecture.id } })} accent />
        </Row>

        <Segmented options={['Summary', 'Transcript'] as ('Summary' | 'Transcript')[]} value={tab} onChange={setTab} style={{ marginHorizontal: space.xl, marginTop: space.xl }} />

        {tab === 'Summary' ? (
          <FadeIn key="sum" style={{ paddingHorizontal: space.xl, marginTop: space.lg, gap: space.md }}>
            {!sum ? (
              lecture.transcript.trim() ? (
                <Card tone="lavender">
                  <Text style={type.subheading}>No summary yet</Text>
                  <Text style={[type.caption, { marginTop: 4 }]}>Generate an overview, key points, highlights and key terms.</Text>
                  <Button
                    label="Summarise lecture"
                    icon="sparkles"
                    loading={busy === 'summary'}
                    onPress={summarise}
                    small
                    style={{ alignSelf: 'flex-start', marginTop: space.md }}
                  />
                </Card>
              ) : (
                <Empty icon="document-text-outline" title="No transcript" body="Add a transcript or notes in the Transcript tab to unlock summaries and study tools." />
              )
            ) : (
              <>
                <Card tone="navy">
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text style={{ color: colors.lavender, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 }}>OVERVIEW</Text>
                    <Pressable onPress={summarise} hitSlop={8}>
                      <Ionicons name="refresh" size={16} color="rgba(255,255,255,0.5)" />
                    </Pressable>
                  </Row>
                  <Text style={{ color: colors.white, fontSize: 16, lineHeight: 24, marginTop: space.sm }}>{sum.overview}</Text>
                </Card>

                {sum.important.length > 0 && (
                  <Card style={{ borderLeftWidth: 4, borderLeftColor: colors.warning }}>
                    <Row gap={6}>
                      <Ionicons name="alert-circle" size={16} color={colors.warning} />
                      <Text style={[type.micro, { color: colors.warning }]}>Flagged as important</Text>
                    </Row>
                    {sum.important.map((p, i) => (
                      <Text key={i} style={[type.body, { marginTop: space.sm }]}>
                        {p}
                      </Text>
                    ))}
                  </Card>
                )}

                <Card>
                  <Text style={type.micro}>Key points</Text>
                  {sum.keyPoints.map((p, i) => (
                    <Row key={i} gap={space.md} style={{ alignItems: 'flex-start', marginTop: space.md }}>
                      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.lavenderSoft, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.lavenderInk }}>{i + 1}</Text>
                      </View>
                      <Text style={[type.body, { flex: 1 }]}>{p}</Text>
                    </Row>
                  ))}
                </Card>

                {sum.terms.length > 0 && (
                  <Card>
                    <Text style={type.micro}>Key terms</Text>
                    {sum.terms.map((t) => (
                      <View key={t.term} style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border }}>
                        <Text style={type.bodyStrong}>{t.term}</Text>
                        <Text style={[type.body, { color: colors.textMuted, fontSize: 14 }]}>{t.definition}</Text>
                      </View>
                    ))}
                  </Card>
                )}

                {lecture.highlights.length > 0 && (
                  <Card tone="lavender">
                    <Text style={[type.micro, { color: colors.lavenderInk }]}>Your highlights</Text>
                    {lecture.highlights.map((h) => (
                      <Text key={h} style={[type.body, { marginTop: space.sm }]}>
                        ★ {h}
                      </Text>
                    ))}
                  </Card>
                )}
                <Row style={{ justifyContent: 'center' }}>
                  <Tag label={sum.generatedBy === 'cloud' ? 'Summarised by UniCircle AI' : 'Summarised on-device'} />
                </Row>
              </>
            )}
          </FadeIn>
        ) : (
          <FadeIn key="tr" style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
            <Text style={[type.caption, { marginBottom: space.md }]}>Tap a sentence to highlight it. Highlights are added to your flashcards and quizzes.</Text>
            <Card>
              {lecture.transcript.trim() ? (
                <Text style={type.body}>
                  {splitSentences(lecture.transcript).map((sentence, i) => {
                    const on = lecture.highlights.includes(sentence);
                    const imp = sum?.important.includes(sentence);
                    return (
                      <Text
                        key={i}
                        onPress={() => actions.toggleHighlight(lecture.id, sentence)}
                        style={{ backgroundColor: on ? colors.lavender : imp ? colors.warningSoft : 'transparent', borderRadius: 4 }}
                      >
                        {sentence}{' '}
                      </Text>
                    );
                  })}
                </Text>
              ) : (
                <Text style={type.caption}>No transcript yet.</Text>
              )}
            </Card>
            <Button
              label="Edit transcript"
              icon="create-outline"
              variant="ghost"
              small
              style={{ alignSelf: 'center', marginTop: space.lg }}
              onPress={() => router.push({ pathname: '/add', params: { type: 'lecture', lectureId: lecture.id } })}
            />
          </FadeIn>
        )}
      </ScrollView>
    </View>
  );
}

function ToolButton({ icon, label, onPress, loading, accent }: { icon: IconName; label: string; onPress: () => void; loading?: boolean; accent?: boolean }) {
  return (
    <PressableScale
      onPress={onPress}
      style={{
        flex: 1,
        alignItems: 'center',
        paddingVertical: space.md,
        borderRadius: radius.lg,
        backgroundColor: accent ? colors.navy : colors.surface,
        borderWidth: 1,
        borderColor: accent ? colors.navy : colors.border,
      }}
    >
      <Ionicons name={loading ? 'hourglass-outline' : icon} size={20} color={accent ? colors.lavender : colors.lavenderInk} />
      <Text style={[type.caption, { marginTop: 4, fontWeight: '700', color: accent ? colors.white : colors.navy }]}>{loading ? 'Working…' : label}</Text>
    </PressableScale>
  );
}
