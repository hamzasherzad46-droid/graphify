import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Empty, FadeIn, PressableScale, Ring, Row, SheetHeader } from '@/components/ui';
import { goBack } from '@/components/doc';
import { actions, moduleById, useApp } from '@/store';
import { confirm } from '@/lib/confirm';
import { clock, useSecond } from '@/lib/focus';
import { answerMock, answered, grade, markMock, mockStatus, percent, retakeMock, startMock, submitMock } from '@/lib/mock';
import { showToast } from '@/lib/toast';
import type { MockExam, MockQuestion } from '@/data/types';
import { colors, radius, space, type } from '@/lib/theme';

/** A mock exam: the rules, the paper against the clock, then the marked results. */
export default function MockScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const m = s.mocks?.find((x) => x.id === id);
  const status = m ? mockStatus(m) : null;

  // Marking stopped part-way (the app was closed): carry on.
  useEffect(() => {
    if (m && status === 'marking') markMock(m.id).catch(() => {});
  }, [m, status]);

  if (!m)
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title="Mock exam" onClose={goBack} closeIcon="chevron-back" />
        <Empty icon="document-text-outline" title="Mock exam not found" body="It may have been deleted on another device." action="Back to Study" onAction={() => router.replace('/study' as never)} />
      </View>
    );
  if (status === 'running') return <Paper m={m} />;
  if (status === 'marking')
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title={m.title} onClose={goBack} closeIcon="chevron-back" />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.ink} />
          <Text style={[type.heading, { marginTop: space.lg, textAlign: 'center' }]}>Marking your answers…</Text>
          <Text style={[type.caption, { marginTop: 6, textAlign: 'center' }]}>{m.timedOut ? 'Time’s up, so your paper was handed in.' : 'This takes a few seconds.'}</Text>
        </View>
      </View>
    );
  if (status === 'done') return <Results m={m} />;
  return <Intro m={m} />;
}

function Intro({ m }: { m: MockExam }) {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const mod = moduleById(s, m.moduleId);
  const mcq = m.questions.filter((q) => q.type === 'mcq').length;
  const written = m.questions.length - mcq;
  const total = m.questions.reduce((a, q) => a + q.marks, 0);
  const remove = () =>
    confirm('Delete this mock exam?', 'The questions will be gone for good.', 'Delete', () => {
      actions.deleteMock(m.id);
      goBack();
    });
  const rules: [React.ComponentProps<typeof Ionicons>['name'], string][] = [
    ['time-outline', `${m.minutes} minutes. The clock keeps going if you leave the app.`],
    ['list-outline', `${m.questions.length} questions, ${total} marks: ${mcq} multiple choice${written ? ` and ${written} written` : ''}.`],
    ['checkmark-done-outline', 'Answer in any order. When time runs out, your paper is handed in for you.'],
    ['ribbon-outline', m.madeBy === 'cloud' ? 'Written by UniCircle AI from your lecture notes.' : 'Made on your phone from your lecture notes.'],
  ];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Mock exam" onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + 48, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        <Text style={[type.micro, { color: mod.color }]}>{mod.name}</Text>
        <Text style={[type.title, { marginTop: 4 }]}>{m.title}</Text>
        <Card style={{ marginTop: space.xl, gap: space.lg }}>
          {rules.map(([icon, text]) => (
            <Row key={text} gap={space.md} style={{ alignItems: 'flex-start' }}>
              <Ionicons name={icon} size={20} color={colors.lavenderInk} style={{ marginTop: 2 }} />
              <Text style={[type.body, { flex: 1 }]}>{text}</Text>
            </Row>
          ))}
        </Card>
        <Button label="Start exam" icon="play" style={{ marginTop: space.xl }} onPress={() => startMock(m.id)} />
        <Button label="Delete" variant="ghost" style={{ marginTop: space.sm }} onPress={remove} />
      </ScrollView>
    </View>
  );
}

function Paper({ m }: { m: MockExam }) {
  const now = useSecond();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(() => Math.max(0, m.questions.findIndex((q) => !answered(m, q.id))));
  const q = m.questions[Math.min(index, m.questions.length - 1)];
  const left = Math.max(0, (m.endsAt ?? now) - now);
  const low = left < 5 * 60_000;
  const done = m.questions.filter((x) => answered(m, x.id)).length;
  const last = index >= m.questions.length - 1;

  // A warning five minutes before the end (only on papers longer than that).
  const warned = useRef(false);
  useEffect(() => {
    if (!warned.current && low && left > 0 && m.minutes > 5) {
      warned.current = true;
      showToast({ title: '5 minutes left', body: `${done} of ${m.questions.length} answered.`, icon: 'time-outline' }, 6000);
    }
  }, [low, left, done, m.minutes, m.questions.length]);

  const handIn = () => {
    const blank = m.questions.length - done;
    confirm('Hand in your paper?', blank ? `${blank} question${blank === 1 ? ' is' : 's are'} still blank and will score 0.` : 'You can’t change your answers after this.', 'Hand in', () => {
      submitMock(m.id).catch(() => {});
    });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SheetHeader
        title={`Question ${index + 1} of ${m.questions.length}`}
        onClose={goBack}
        closeIcon="chevron-back"
        right={
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, height: 36, borderRadius: radius.pill, backgroundColor: low ? colors.dangerSoft : colors.surfaceAlt }}
            accessible
            accessibilityLabel={`${Math.ceil(left / 60_000)} minutes left`}
          >
            <Ionicons name="time-outline" size={16} color={low ? colors.danger : colors.text} />
            <Text style={{ fontWeight: '800', fontSize: 15, color: low ? colors.danger : colors.text, fontVariant: ['tabular-nums'] }}>{clock(left)}</Text>
          </View>
        }
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + 48, maxWidth: 680, width: '100%', alignSelf: 'center' }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: 2 }}>
          {m.questions.map((x, i) => {
            const on = i === index;
            const has = answered(m, x.id);
            return (
              <PressableScale
                key={x.id}
                onPress={() => setIndex(i)}
                accessibilityLabel={`Question ${i + 1}${has ? ', answered' : ''}`}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: radius.pill,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: has ? colors.navy : colors.surface,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? colors.blue : has ? colors.navy : colors.border,
                }}
              >
                <Text style={{ fontWeight: '700', fontSize: 14, color: has ? colors.white : colors.text }}>{i + 1}</Text>
              </PressableScale>
            );
          })}
        </ScrollView>

        <FadeIn key={q.id}>
          <Text style={[type.micro, { marginTop: space.xl }]}>
            {q.type === 'mcq' ? 'Multiple choice' : 'Written answer'} · {q.marks} mark{q.marks === 1 ? '' : 's'}
          </Text>
          <Text style={[type.title, { fontSize: 22, lineHeight: 30, marginTop: space.sm }]}>{q.prompt}</Text>
          {q.type === 'mcq' ? <Choices m={m} q={q} /> : <Written m={m} q={q} />}
        </FadeIn>

        <Row gap={space.md} style={{ marginTop: space.xl }}>
          <Button label="Previous" icon="arrow-back" variant="ghost" style={{ flex: 1 }} disabled={index === 0} onPress={() => setIndex(index - 1)} />
          {last ? <Button label="Hand in" icon="checkmark" style={{ flex: 1 }} onPress={handIn} /> : <Button label="Next" icon="arrow-forward" style={{ flex: 1 }} onPress={() => setIndex(index + 1)} />}
        </Row>
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.lg }]}>
          {done} of {m.questions.length} answered
        </Text>
        {!last ? <Button label="Hand in now" variant="ghost" small style={{ alignSelf: 'center', marginTop: space.sm }} onPress={handIn} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Choices({ m, q }: { m: MockExam; q: MockQuestion }) {
  const picked = m.answers[q.id]?.choice;
  return (
    <View style={{ gap: space.sm, marginTop: space.xl }} accessibilityRole="radiogroup">
      {(q.options || []).map((o, i) => {
        const on = picked === i;
        return (
          <PressableScale
            key={i}
            onPress={() => answerMock(m.id, q.id, { choice: i })}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: on ? colors.blueSoft : colors.surface, borderWidth: 1.5, borderColor: on ? colors.blue : colors.border }}
          >
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: on ? colors.blue : colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontWeight: '800', color: on ? colors.white : colors.ink, fontSize: 14 }}>{'ABCD'[i]}</Text>
            </View>
            <Text style={[type.body, { flex: 1 }]}>{o}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

function Written({ m, q }: { m: MockExam; q: MockQuestion }) {
  const text = m.answers[q.id]?.text ?? '';
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return (
    <View style={{ marginTop: space.xl }}>
      <TextInput
        value={text}
        onChangeText={(v) => answerMock(m.id, q.id, { text: v })}
        multiline
        maxLength={6000}
        placeholder="Write your answer…"
        placeholderTextColor={colors.textFaint}
        accessibilityLabel="Your answer"
        style={{ minHeight: 220, backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: space.lg, fontSize: 16, lineHeight: 23, color: colors.text, textAlignVertical: 'top' }}
      />
      <Text style={[type.caption, { marginTop: space.sm, textAlign: 'right' }]}>
        {words} word{words === 1 ? '' : 's'}
      </Text>
    </View>
  );
}

function Results({ m }: { m: MockExam }) {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const mod = moduleById(s, m.moduleId);
  const pct = percent(m);
  const taken = m.startedAt && m.submittedAt ? Math.max(1, Math.round((Date.parse(m.submittedAt) - Date.parse(m.startedAt)) / 60_000)) : null;
  const hasWritten = m.questions.some((q) => q.type === 'written');
  const again = () => {
    const next = retakeMock(m.id);
    if (next) router.replace(`/mock/${next}` as never);
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={m.title} onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + 48, maxWidth: 680, width: '100%', alignSelf: 'center' }}>
        <FadeIn style={{ alignItems: 'center', marginTop: space.lg }}>
          <Ring value={pct / 100} size={132} label={`${pct}%`} color={mod.color} />
          <Text style={[type.title, { marginTop: space.xl, textAlign: 'center' }]}>{grade(pct)}</Text>
          <Text style={[type.body, { color: colors.textMuted, textAlign: 'center', marginTop: 6 }]}>
            {m.score} of {m.total} marks · {m.timedOut ? 'time ran out, so it was handed in for you' : taken ? `${taken} of ${m.minutes} minutes` : `${m.minutes} minutes`}
          </Text>
        </FadeIn>
        {hasWritten ? (
          <Text style={[type.caption, { marginTop: space.xl, lineHeight: 21, textAlign: 'center' }]}>
            {m.markedBy === 'cloud'
              ? 'Written answers were marked by UniCircle AI against the mark scheme. Use it as a guide: a real examiner may mark differently.'
              : 'Written answers were checked on your phone for the key points from your notes. It can’t judge how well you argue, so treat the mark as a rough guide.'}
          </Text>
        ) : null}

        <Text style={[type.heading, { marginTop: space.xxl, marginBottom: space.md }]}>Your answers</Text>
        <View style={{ gap: space.md }}>
          {m.questions.map((q, i) => (
            <Review key={q.id} n={i + 1} q={q} m={m} />
          ))}
        </View>

        <View style={{ gap: space.md, marginTop: space.xl }}>
          <Button label="Try it again" icon="refresh" onPress={again} />
          <Button label="New mock exam" icon="create-outline" variant="ghost" onPress={() => router.replace({ pathname: '/mock/new', params: { moduleId: m.moduleId, ...(m.examId ? { examId: m.examId } : {}) } } as never)} />
          <Button
            label="Delete these results"
            variant="ghost"
            small
            style={{ alignSelf: 'center' }}
            onPress={() =>
              confirm('Delete these results?', 'This mock exam and your answers will be gone for good.', 'Delete', () => {
                actions.deleteMock(m.id);
                goBack();
              })
            }
          />
        </View>
      </ScrollView>
    </View>
  );
}

function Review({ n, q, m }: { n: number; q: MockQuestion; m: MockExam }) {
  const mark = m.marks?.[q.id];
  const a = m.answers[q.id];
  const full = !!mark && mark.score === mark.marks;
  const none = !mark || mark.score === 0;
  const icon = full ? 'checkmark-circle' : none ? 'close-circle' : 'remove-circle';
  const tint = full ? colors.success : none ? colors.danger : colors.warning;
  return (
    <Card style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={6}>
          <Ionicons name={icon} size={20} color={tint} />
          <Text style={type.micro}>Question {n}</Text>
        </Row>
        <Text style={[type.bodyStrong, { color: tint }]}>
          {mark?.score ?? 0}/{q.marks}
        </Text>
      </Row>
      <Text style={type.bodyStrong}>{q.prompt}</Text>
      {q.type === 'mcq' ? (
        <>
          <Text style={type.body}>
            <Text style={{ color: colors.textMuted }}>Your answer: </Text>
            {a?.choice != null ? q.options?.[a.choice] : 'Not answered'}
          </Text>
          {!full && q.answer != null ? (
            <Text style={type.body}>
              <Text style={{ color: colors.textMuted }}>Correct answer: </Text>
              {q.options?.[q.answer]}
            </Text>
          ) : null}
          {q.explanation ? <Text style={type.caption}>{q.explanation}</Text> : null}
        </>
      ) : (
        <>
          <Text style={[type.micro, { marginTop: space.sm }]}>Your answer</Text>
          <Text style={type.body}>{a?.text?.trim() || 'Not answered'}</Text>
          {mark?.feedback ? (
            <View style={{ backgroundColor: colors.lavenderSoft, borderRadius: radius.md, padding: space.md, marginTop: space.sm }}>
              <Text style={[type.micro, { color: colors.lavenderInk }]}>Feedback</Text>
              <Text style={[type.body, { marginTop: 4 }]}>{mark.feedback}</Text>
            </View>
          ) : null}
          {q.modelAnswer ? (
            <>
              <Text style={[type.micro, { marginTop: space.sm }]}>A strong answer</Text>
              <Text style={type.body}>{q.modelAnswer}</Text>
            </>
          ) : null}
          {q.markScheme?.length ? (
            <>
              <Text style={[type.micro, { marginTop: space.sm }]}>Marks for</Text>
              {q.markScheme.map((p) => (
                <Row key={p} gap={space.sm} style={{ alignItems: 'flex-start' }}>
                  <Text style={type.body}>•</Text>
                  <Text style={[type.body, { flex: 1 }]}>{p}</Text>
                </Row>
              ))}
            </>
          ) : null}
        </>
      )}
    </Card>
  );
}
