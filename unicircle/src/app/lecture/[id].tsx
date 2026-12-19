import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shareNotes } from '@/lib/notes-export';
import { Button, Card, Empty, FadeIn, IconButton, Row, Segmented, SheetHeader, Tag } from '@/components/ui';
import { Stepper } from '@/components/study-path';
import { actions, moduleById, useApp } from '@/store';
import { ai, aiReady, AI_WORDS } from '@/ai';
import { splitSentences } from '@/ai/local';
import { buildStudySet, journey, nextAction, type StepKey } from '@/lib/study';
import { confirm } from '@/lib/confirm';
import { showToast } from '@/lib/toast';
import { colors, space, type } from '@/lib/theme';
import { fmtDate, fmtDuration, fmtLength } from '@/lib/date';
import type { TranscriptSegment } from '@/data/types';

export default function LectureScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const lecture = s.lectures.find((l) => l.id === id);
  const [tab, setTab] = useState<'Summary' | 'Transcript'>('Summary');
  const [busy, setBusy] = useState<null | 'summary' | 'build' | 'transcribe'>(null);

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
  const j = journey(s, lecture);
  const next = nextAction(j);

  const summarise = async () => {
    setBusy('summary');
    const summary = await ai.summarise(lecture.transcript, lecture.title);
    actions.updateLecture(lecture.id, (l) => ({ ...l, summary }));
    setBusy(null);
    setTab('Summary');
  };
  /** Makes the flashcards and quiz together, then opens whichever was asked for (the cards by default). */
  const build = async (open: 'cards' | 'quiz' = 'cards') => {
    setBusy('build');
    const ids = await buildStudySet(lecture.id);
    setBusy(null);
    if (open === 'quiz' && ids.quizId) router.push({ pathname: '/quiz/[id]', params: { id: ids.quizId, from: 'lecture' } });
    else if (ids.deckId) router.push({ pathname: '/deck/[id]', params: { id: ids.deckId, from: 'lecture' } });
  };
  /** A recording saved without a transcript (offline, or the allowance ran out) can be transcribed later. */
  const canTranscribe = !!lecture.audioUri && !lecture.transcript.trim() && aiReady();
  const transcribe = async () => {
    if (!lecture.audioUri || busy) return;
    setBusy('transcribe');
    const t = await ai.transcribe(lecture.audioUri, Math.max(1, lecture.durationSec));
    if (!t?.text) {
      setBusy(null);
      return showToast({ title: 'Couldn’t transcribe the recording', body: 'Check your connection and try again. If you recorded this in a browser, the recording may not be on this device any more.', icon: 'cloud-offline-outline' });
    }
    actions.updateLecture(lecture.id, (l) => ({ ...l, transcript: t.text, segments: t.segments }));
    setBusy('summary');
    const summary = await ai.summarise(t.text, lecture.title);
    actions.updateLecture(lecture.id, (l) => ({ ...l, summary }));
    setBusy(null);
    setTab('Summary');
  };
  const editNotes = () => router.push({ pathname: '/add', params: { type: 'lecture', lectureId: lecture.id } });

  const go = () => {
    if (next.kind === 'notes') return canTranscribe ? transcribe() : editNotes();
    if (next.kind === 'summary') return summarise();
    if (next.kind === 'build') return build();
    if ((next.kind === 'cards' || next.kind === 'review') && j.deck) return router.push({ pathname: '/deck/[id]', params: { id: j.deck.id, from: 'lecture' } });
    if (j.quiz) router.push({ pathname: '/quiz/[id]', params: { id: j.quiz.id, from: 'lecture' } });
  };
  const openStep = (k: StepKey) => {
    if (k === 'notes') return setTab('Transcript');
    if (k === 'summary') return sum ? setTab('Summary') : lecture.transcript.trim() ? summarise() : setTab('Transcript');
    if (k === 'cards') return j.deck ? router.push({ pathname: '/deck/[id]', params: { id: j.deck.id, from: 'lecture' } }) : build('cards');
    if (k === 'quiz') return j.quiz ? router.push({ pathname: '/quiz/[id]', params: { id: j.quiz.id, from: 'lecture' } }) : build('quiz');
  };
  const remove = () =>
    confirm('Delete this lecture?', 'Its transcript and summary will be deleted. Flashcards and quizzes made from it are kept.', 'Delete', () => {
      actions.removeLecture(lecture.id);
      showToast({ title: 'Lecture deleted', icon: 'trash-outline', quiet: true });
      router.back();
    });
  const allDone = !j.next;
  const share = () =>
    shareNotes(lecture, m.name)
      .then((how) => {
        if (how === 'saved') showToast({ title: 'Notes saved', body: 'As a text file in your downloads.', icon: 'download-outline', quiet: true });
      })
      .catch(() => showToast({ title: 'Couldn’t share the notes', body: 'Try again in a moment.', icon: 'alert-circle-outline' }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader
        title={m.name}
        onClose={() => router.back()}
        closeIcon="chevron-back"
        right={
          <Row gap={space.sm}>
            <IconButton icon="share-outline" size={40} label="Share notes" onPress={share} />
            <IconButton icon="trash-outline" size={40} label="Delete lecture" onPress={remove} />
          </Row>
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <FadeIn style={{ paddingHorizontal: space.xl }}>
          <Text style={type.title}>{lecture.title}</Text>
          <Text style={[type.caption, { marginTop: 6 }]}>
            {fmtDate(lecture.date)}
            {lecture.durationSec ? ` · ${fmtLength(lecture.durationSec)} recorded` : ''}
            {lecture.transcript.trim() ? ` · ${splitSentences(lecture.transcript).length} sentences` : ''}
          </Text>
        </FadeIn>

        {/* The study path: what's done, and one clear next step. */}
        <FadeIn delay={60} style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          <Card style={{ padding: space.xl }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: space.lg }}>
              <Text style={type.micro}>Study path</Text>
              <Text style={[type.caption, { color: allDone ? colors.success : colors.textMuted, fontWeight: '600' }]}>
                {allDone ? 'All done' : `${j.done} of ${j.steps.length} done`}
              </Text>
            </Row>
            <Stepper steps={j.steps} onStep={openStep} />
            {fresh && j.deck && j.quiz ? (
              <Row gap={8} style={{ marginTop: space.lg, backgroundColor: colors.successSoft, borderRadius: 12, padding: 12 }}>
                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                <Text style={[type.caption, { color: colors.ink, flex: 1 }]}>
                  Made from your lecture just now: a summary, {j.deck.cards.length} flashcards and a {j.quiz.questions.length}-question quiz.
                </Text>
              </Row>
            ) : null}
            <Button
              label={busy === 'build' ? 'Making flashcards & quiz…' : busy === 'summary' ? 'Summarising…' : busy === 'transcribe' ? 'Transcribing…' : canTranscribe && next.kind === 'notes' ? 'Transcribe recording' : next.label}
              icon={(canTranscribe && next.kind === 'notes' ? 'mic-outline' : next.icon) as never}
              variant={allDone ? 'ghost' : 'primary'}
              loading={!!busy}
              onPress={go}
              style={{ marginTop: space.lg }}
            />
            <Pressable
              onPress={() => router.push({ pathname: '/ask', params: { lectureId: lecture.id } })}
              hitSlop={8}
              style={{ alignSelf: 'center', marginTop: space.md, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}
              accessibilityRole="button"
            >
              <Ionicons name="sparkles-outline" size={15} color={colors.blue} />
              <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>{AI_WORDS.askLecture}</Text>
            </Pressable>
          </Card>
        </FadeIn>

        <Segmented options={['Summary', 'Transcript'] as ('Summary' | 'Transcript')[]} value={tab} onChange={setTab} style={{ marginHorizontal: space.xl, marginTop: space.xl }} />

        {tab === 'Summary' ? (
          <FadeIn key="sum" style={{ paddingHorizontal: space.xl, marginTop: space.lg, gap: space.md }}>
            {!sum ? (
              lecture.transcript.trim() ? (
                <Card tone="lavender">
                  <Text style={type.subheading}>No summary yet</Text>
                  <Text style={[type.caption, { marginTop: 4 }]}>Tap Summarise lecture above for an overview, key points and key terms. It takes a few seconds.</Text>
                </Card>
              ) : (
                <Empty
                  flush
                  icon="document-text-outline"
                  title="No transcript"
                  body={canTranscribe ? 'Tap Transcribe recording above and UniCircle AI will write it out, with timestamps.' : 'Add a transcript or notes in the Transcript tab to unlock summaries and study tools.'}
                />
              )
            ) : (
              <>
                <Card>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text style={[type.micro, { color: colors.lavenderInk }]}>Overview</Text>
                    <Pressable onPress={summarise} hitSlop={14} accessibilityRole="button" accessibilityLabel="Summarise again">
                      <Ionicons name="refresh" size={17} color={colors.textMuted} />
                    </Pressable>
                  </Row>
                  <Text style={[type.body, { marginTop: space.sm }]}>{sum.overview}</Text>
                  {sum.topics?.length ? (
                    <Row gap={6} style={{ flexWrap: 'wrap', marginTop: space.md }}>
                      {sum.topics.map((t) => (
                        <Tag key={t} label={t} />
                      ))}
                    </Row>
                  ) : null}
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
                        <Text style={{ fontSize: 13, fontWeight: '800', color: colors.lavenderInk }}>{i + 1}</Text>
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
                  <Tag label={AI_WORDS.summaryTag(sum.generatedBy)} />
                </Row>
                {/* Read to the end, and the next step is right here rather than back at the top. */}
                {!allDone && next.kind !== 'summary' ? (
                  <Card tone="navy" style={{ marginTop: space.sm, padding: space.xl }}>
                    <Text style={{ color: colors.lavender, fontWeight: '600', fontSize: 15 }}>Next step</Text>
                    <Text style={{ color: colors.white, fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4, marginTop: 6 }}>
                      {next.kind === 'quiz' ? 'Check what stuck with a quick quiz' : next.kind === 'notes' ? 'Add a bit more detail to your notes' : 'Test yourself while it’s fresh'}
                    </Text>
                    <Button label={busy === 'build' ? 'Making flashcards & quiz…' : next.label} icon={next.icon as never} variant="accent" small loading={!!busy} onPress={go} style={{ alignSelf: 'flex-start', marginTop: space.lg }} />
                  </Card>
                ) : null}
              </>
            )}
          </FadeIn>
        ) : (
          <FadeIn key="tr" style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
            <Text style={[type.caption, { marginBottom: space.md }]}>Tap a sentence to highlight it. Highlights are added to your flashcards and quizzes.</Text>
            <Card>
              {lecture.transcript.trim() && lecture.segments?.length ? (
                <View style={{ gap: space.lg }}>
                  {timeBlocks(lecture.segments).map((b) => (
                    <View key={b.start}>
                      <Text style={[type.caption, { fontSize: 13, fontWeight: '700', color: colors.lavenderInk, fontVariant: ['tabular-nums'], marginBottom: 4 }]}>{fmtDuration(b.start)}</Text>
                      <Sentences text={b.text} highlights={lecture.highlights} important={sum?.important} onToggle={(x) => actions.toggleHighlight(lecture.id, x)} />
                    </View>
                  ))}
                </View>
              ) : lecture.transcript.trim() ? (
                <Sentences text={lecture.transcript} highlights={lecture.highlights} important={sum?.important} onToggle={(x) => actions.toggleHighlight(lecture.id, x)} />
              ) : (
                <Text style={type.caption}>{canTranscribe ? 'Your recording is saved. Tap Transcribe recording at the top to get the transcript.' : 'No transcript yet.'}</Text>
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

/** The transcript as tappable sentences: tap one to highlight it. */
function Sentences({ text, highlights, important, onToggle }: { text: string; highlights: string[]; important?: string[]; onToggle: (sentence: string) => void }) {
  return (
    <Text style={type.body}>
      {splitSentences(text).map((sentence, i) => {
        const on = highlights.includes(sentence);
        const imp = important?.includes(sentence);
        return (
          <Text key={i} onPress={() => onToggle(sentence)} style={{ backgroundColor: on ? colors.lavender : imp ? colors.warningSoft : 'transparent', borderRadius: 4 }}>
            {sentence}{' '}
          </Text>
        );
      })}
    </Text>
  );
}

/** Groups timestamped pieces into paragraphs of about a minute, each starting at its time. */
function timeBlocks(segments: TranscriptSegment[]) {
  const out: { start: number; text: string }[] = [];
  for (const seg of segments) {
    const last = out[out.length - 1];
    if (last && seg.start - last.start < 60) last.text += ' ' + seg.text.trim();
    else out.push({ start: Math.floor(seg.start), text: seg.text.trim() });
  }
  return out;
}
