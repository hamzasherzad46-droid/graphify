import { useRef, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Empty, FadeIn, ProgressBar, Ring, Row, SheetHeader, tap } from '@/components/ui';
import { Stepper } from '@/components/study-path';
import { actions, moduleById, useApp } from '@/store';
import { buildStudySet, journey, lectureQuiz } from '@/lib/study';
import { colors, shadow, space, type } from '@/lib/theme';

const useNative = Platform.OS !== 'web';

export default function DeckScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const deck = s.decks.find((d) => d.id === id);
  // Snapshot the review queue when the session starts: due cards first, then the rest if none are due.
  const [queue, setQueue] = useState<string[]>(() => {
    if (!deck) return [];
    const due = deck.cards.filter((c) => new Date(c.due) <= new Date());
    return (due.length ? due : deck.cards).map((c) => c.id);
  });
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [correct, setCorrect] = useState(0);
  const [missed, setMissed] = useState<string[]>([]);
  const [making, setMaking] = useState(false);
  const flip = useRef(new Animated.Value(0)).current;

  if (!deck) return <Empty icon="layers-outline" title="Deck not found" body="" />;
  if (!deck.cards.length) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title={deck.title} onClose={() => router.back()} closeIcon="chevron-back" />
        <Empty icon="layers-outline" title="Not enough to make cards from" body="Add more detail to the lecture notes, then make the flashcards again." />
      </View>
    );
  }
  const m = moduleById(s, deck.moduleId);
  const done = index >= queue.length;
  const card = deck.cards.find((c) => c.id === queue[index]);
  const lecture = deck.lectureId ? s.lectures.find((l) => l.id === deck.lectureId) : undefined;
  const quiz = deck.lectureId ? lectureQuiz(s, deck.lectureId) : undefined;
  const path = lecture ? journey(s, lecture) : undefined;

  const toggle = () => {
    tap();
    Animated.spring(flip, { toValue: flipped ? 0 : 1, useNativeDriver: useNative, friction: 8, tension: 60 }).start();
    setFlipped(!flipped);
  };
  const grade = (ok: boolean) => {
    if (!card) return;
    actions.reviewCard(deck.id, card.id, ok);
    if (ok) setCorrect(correct + 1);
    else setMissed([...missed, card.id]);
    flip.setValue(0);
    setFlipped(false);
    setIndex(index + 1);
  };

  /** Straight back through the cards just missed, while they're fresh. */
  const again = () => {
    setQueue(missed);
    setMissed([]);
    setCorrect(0);
    setIndex(0);
    flip.setValue(0);
    setFlipped(false);
  };
  const toQuiz = async () => {
    if (quiz) return router.replace({ pathname: '/quiz/[id]', params: { id: quiz.id, ...(from ? { from } : {}) } });
    if (!lecture) return;
    setMaking(true);
    const { quizId } = await buildStudySet(lecture.id);
    setMaking(false);
    if (quizId) router.replace({ pathname: '/quiz/[id]', params: { id: quizId, ...(from ? { from } : {}) } });
  };
  const tookQuiz = !!quiz?.attempts.length;

  const frontRot = flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRot = flip.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const face = {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 28,
    padding: space.xxl,
    justifyContent: 'center' as const,
    backfaceVisibility: 'hidden' as const,
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingBottom: insets.bottom + space.xl }}>
      <SheetHeader title={deck.title} onClose={() => router.back()} closeIcon="chevron-back" />
      <View style={{ paddingHorizontal: space.xl }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
          <Text style={[type.caption, { color: m.color, fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>
            {m.name} · Flashcards
          </Text>
          <Text style={type.caption}>
            {Math.min(index + 1, queue.length)} / {queue.length}
          </Text>
        </Row>
        <ProgressBar value={queue.length ? index / queue.length : 0} color={m.color} />
      </View>

      {done ? (
        // Scrolls when the screen is short (Safari with its toolbars), centred otherwise.
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: space.xl }}>
        <FadeIn>
          <View style={{ alignItems: 'center' }}>
            <Ring value={queue.length ? correct / queue.length : 1} size={108} label={`${correct}/${queue.length}`} color={m.color} />
            <Text style={[type.title, { marginTop: space.lg, textAlign: 'center' }]}>{correct === queue.length ? 'You knew every card' : 'Session complete'}</Text>
            <Text style={[type.body, { color: colors.textMuted, textAlign: 'center', marginTop: 6 }]}>
              {missed.length
                ? `${missed.length} to work on. They’ll come back tomorrow; the ones you knew are spaced further out.`
                : 'Each card is now spaced further out, so you’ll see it again just before you’d forget it.'}
            </Text>
          </View>
          {path ? (
            <View style={{ marginTop: space.xl, padding: space.lg, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <Stepper steps={path.steps} details={false} />
            </View>
          ) : null}
          <View style={{ gap: space.md, marginTop: space.xl }}>
            {lecture && (quiz?.questions.length || !quiz) ? (
              <Button
                label={making ? 'Making the quiz…' : tookQuiz ? 'Retake the quiz' : quiz ? `Next: take the quiz · ${quiz.questions.length} questions` : 'Next: make a quiz'}
                icon="arrow-forward"
                loading={making}
                onPress={toQuiz}
              />
            ) : null}
            {missed.length ? <Button label={`Go over the ${missed.length} you missed`} icon="refresh" variant="ghost" onPress={again} /> : null}
            <Button label={from === 'lecture' ? 'Back to lecture' : 'Done'} variant={lecture ? 'ghost' : 'primary'} onPress={() => router.back()} />
          </View>
        </FadeIn>
        </ScrollView>
      ) : card ? (
        <>
          <Pressable onPress={toggle} style={{ flex: 1, margin: space.xl }} accessibilityRole="button" accessibilityLabel="Flip card">
            <Animated.View style={[face, shadow, { backgroundColor: colors.surface, transform: [{ perspective: 1000 }, { rotateY: frontRot }] }]}>
              <Text style={type.micro}>Question</Text>
              <Text style={[type.title, { fontSize: 24, lineHeight: 32, marginTop: space.md }]}>{card.front}</Text>
              <Text style={[type.caption, { position: 'absolute', bottom: space.xl, alignSelf: 'center' }]}>Tap to reveal</Text>
            </Animated.View>
            <Animated.View style={[face, { backgroundColor: colors.navy, transform: [{ perspective: 1000 }, { rotateY: backRot }] }]}>
              <Text style={[type.micro, { color: colors.lavender }]}>Answer</Text>
              <Text style={{ color: colors.white, fontSize: 22, lineHeight: 31, fontWeight: '700', marginTop: space.md }}>{card.back}</Text>
            </Animated.View>
          </Pressable>
          <Row gap={space.md} style={{ paddingHorizontal: space.xl }}>
            <Button label="Still learning" variant="ghost" style={{ flex: 1, paddingHorizontal: space.md }} disabled={!flipped} onPress={() => grade(false)} />
            <Button label="Knew it" icon="checkmark" variant="accent" style={{ flex: 1, paddingHorizontal: space.md }} disabled={!flipped} onPress={() => grade(true)} />
          </Row>
          <Text style={[type.caption, { textAlign: 'center', marginTop: space.lg }]}>
            Spaced repetition · box {card.box + 1} of 5
          </Text>
        </>
      ) : null}
    </View>
  );
}
