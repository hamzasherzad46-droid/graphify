import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Empty, FadeIn, PressableScale, ProgressBar, Ring, Row, SheetHeader } from '@/components/ui';
import { actions, moduleById, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';

export default function QuizScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const quiz = s.quizzes.find((q) => q.id === id);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  if (!quiz) return <Empty icon="help-buoy-outline" title="Quiz not found" body="" />;
  const m = moduleById(s, quiz.moduleId);
  const q = quiz.questions[index];
  const total = quiz.questions.length;

  if (!total) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title={quiz.title} onClose={() => router.back()} closeIcon="chevron-back" />
        <Empty icon="help-buoy-outline" title="Not enough material" body="Add more detail to the lecture transcript and generate the quiz again." />
      </View>
    );
  }

  const choose = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    if (i === q.answer) setScore(score + 1);
  };
  const next = () => {
    if (index + 1 >= total) {
      actions.recordQuizAttempt(quiz.id, score, total);
      setFinished(true);
    } else {
      setIndex(index + 1);
      setPicked(null);
    }
  };
  const restart = () => {
    setIndex(0);
    setPicked(null);
    setScore(0);
    setFinished(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={quiz.title} onClose={() => router.back()} closeIcon="chevron-back" />
      {finished ? (
        <FadeIn style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl }}>
          <Ring value={score / total} size={120} label={`${score}/${total}`} color={m.color} />
          <Text style={[type.title, { marginTop: space.xl }]}>{score / total >= 0.8 ? 'Excellent work' : score / total >= 0.5 ? 'Solid progress' : 'Keep going'}</Text>
          <Text style={[type.body, { color: colors.textMuted, textAlign: 'center', marginTop: 6 }]}>
            {quiz.attempts.length > 1 ? `Previous best: ${Math.max(...quiz.attempts.slice(0, -1).map((a) => a.score))}/${total}. ` : ''}Review the lecture summary for anything you
            missed.
          </Text>
          <Row gap={space.md} style={{ marginTop: space.xl, alignSelf: 'stretch' }}>
            <Button label="Retry" icon="refresh" variant="ghost" style={{ flex: 1 }} onPress={restart} />
            <Button label="Done" style={{ flex: 1 }} onPress={() => router.back()} />
          </Row>
        </FadeIn>
      ) : (
        <ScrollView contentContainerStyle={{ padding: space.xl, paddingBottom: insets.bottom + 40 }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
            <Text style={[type.caption, { color: m.color, fontWeight: '700' }]}>
              Question {index + 1} of {total}
            </Text>
            <Text style={type.caption}>Score {score}</Text>
          </Row>
          <ProgressBar value={(index + (picked !== null ? 1 : 0)) / total} color={m.color} />
          <FadeIn key={q.id}>
            <Text style={[type.title, { fontSize: 22, lineHeight: 30, marginTop: space.xl }]}>{q.prompt}</Text>
            <View style={{ gap: space.sm, marginTop: space.xl }}>
              {q.options.map((o, i) => {
                const isAnswer = i === q.answer;
                const isPicked = i === picked;
                const reveal = picked !== null;
                const bg = reveal && isAnswer ? colors.successSoft : reveal && isPicked ? colors.dangerSoft : colors.surface;
                const border = reveal && isAnswer ? colors.success : reveal && isPicked ? colors.danger : colors.border;
                return (
                  <PressableScale
                    key={i}
                    onPress={() => choose(i)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.md,
                      padding: space.lg,
                      borderRadius: radius.lg,
                      backgroundColor: bg,
                      borderWidth: 1.5,
                      borderColor: border,
                    }}
                  >
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        backgroundColor: reveal && isAnswer ? colors.success : colors.surfaceAlt,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {reveal && (isAnswer || isPicked) ? (
                        <Ionicons name={isAnswer ? 'checkmark' : 'close'} size={16} color={isAnswer ? colors.white : colors.danger} />
                      ) : (
                        <Text style={{ fontWeight: '800', color: colors.navy, fontSize: 13 }}>{'ABCD'[i]}</Text>
                      )}
                    </View>
                    <Text style={[type.body, { flex: 1 }]}>{o}</Text>
                  </PressableScale>
                );
              })}
            </View>
            {picked !== null && (
              <FadeIn>
                <Card tone="lavender" style={{ marginTop: space.lg }}>
                  <Text style={[type.micro, { color: colors.lavenderInk }]}>{picked === q.answer ? 'Correct' : 'Explanation'}</Text>
                  <Text style={[type.body, { marginTop: 6 }]}>{q.explanation}</Text>
                </Card>
                <Button label={index + 1 >= total ? 'See results' : 'Next question'} icon="arrow-forward" onPress={next} style={{ marginTop: space.lg }} />
              </FadeIn>
            )}
          </FadeIn>
        </ScrollView>
      )}
    </View>
  );
}
