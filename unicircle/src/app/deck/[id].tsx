import { useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Empty, FadeIn, ProgressBar, Row, SheetHeader, tap } from '@/components/ui';
import { actions, moduleById, useApp } from '@/store';
import { colors, shadow, space, type } from '@/lib/theme';

const useNative = Platform.OS !== 'web';

export default function DeckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const deck = s.decks.find((d) => d.id === id);
  // Snapshot the review queue when the session starts: due cards first, then the rest if none are due.
  const queue = useMemo(() => {
    if (!deck) return [];
    const due = deck.cards.filter((c) => new Date(c.due) <= new Date());
    return (due.length ? due : deck.cards).map((c) => c.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck?.id]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [correct, setCorrect] = useState(0);
  const flip = useRef(new Animated.Value(0)).current;

  if (!deck) return <Empty icon="layers-outline" title="Deck not found" body="" />;
  const m = moduleById(s, deck.moduleId);
  const done = index >= queue.length;
  const card = deck.cards.find((c) => c.id === queue[index]);

  const toggle = () => {
    tap();
    Animated.spring(flip, { toValue: flipped ? 0 : 1, useNativeDriver: useNative, friction: 8, tension: 60 }).start();
    setFlipped(!flipped);
  };
  const grade = (ok: boolean) => {
    if (!card) return;
    actions.reviewCard(deck.id, card.id, ok);
    if (ok) setCorrect(correct + 1);
    flip.setValue(0);
    setFlipped(false);
    setIndex(index + 1);
  };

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
        <FadeIn style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.lavenderSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="trophy" size={36} color={colors.lavenderInk} />
          </View>
          <Text style={[type.title, { marginTop: space.lg }]}>Session complete</Text>
          <Text style={[type.body, { color: colors.textMuted, textAlign: 'center', marginTop: 6 }]}>
            You knew {correct} of {queue.length}. Cards you missed will come back sooner; the ones you knew are spaced further out.
          </Text>
          <Button label="Done" onPress={() => router.back()} style={{ marginTop: space.xl, alignSelf: 'stretch' }} />
        </FadeIn>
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
