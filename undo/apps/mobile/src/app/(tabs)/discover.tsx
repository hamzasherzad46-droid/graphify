import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DiscoveryCardDto,
  DiscoveryMode,
  DiscoveryResponseDto,
  LikesDto,
  MatchDto,
  PremiumStateDto,
  SwipeResultDto,
  UndoPassResultDto,
} from '@undo/shared';
import { ApiError, errorMessage, get, post } from '../../lib/api';
import { keys } from '../../lib/cache';
import { onPersonHidden } from '../../lib/hidden-people';
import { markMatchShown } from '../../lib/match-moments';
import { useMe, useSession } from '../../lib/session';
import { Button, IconButton, Loading, Notice, Segmented, Text } from '../../ui/components';
import { Icon, Wordmark } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { PersonCard } from '../../features/PersonCard';
import { MatchMoment } from '../../features/MatchMoment';
import { spacing, useColors } from '../../ui/theme';

const MODES: Array<{ value: DiscoveryMode; label: string }> = [
  { value: 'compatibility', label: 'For you' },
  { value: 'random', label: 'Random' },
];

function haptic(kind: 'light' | 'success') {
  if (Platform.OS === 'web') return;
  const p =
    kind === 'success'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  void p.catch(() => undefined);
}

export default function Discover() {
  const c = useColors();
  const me = useMe();
  const qc = useQueryClient();
  const { capabilities } = useSession();
  const likes = useQuery({ queryKey: keys.likes, queryFn: () => get<LikesDto>('/v1/likes') });
  const likeCount = likes.data?.count ?? 0;
  const premium = useQuery({ queryKey: keys.premium, queryFn: () => get<PremiumStateDto>('/v1/premium') });
  const undux = premium.data?.status.tier === 'undux';
  const [note, setNote] = useState<string | null>(null);
  const [mode, setMode] = useState<DiscoveryMode>('compatibility');
  const [cards, setCards] = useState<DiscoveryCardDto[]>([]);
  const [explanation, setExplanation] = useState('');
  const [loading, setLoading] = useState(true);
  const [exhausted, setExhausted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set when loading the deck itself failed (as opposed to a single like or pass).
  const [loadError, setLoadError] = useState<{ suspended: boolean; message: string } | null>(null);
  const [acting, setActing] = useState(false);
  const [showHow, setShowHow] = useState(false);
  const [match, setMatch] = useState<MatchDto | null>(null);
  const seen = useRef(new Set<string>());
  const scrollRef = useRef<ScrollViewInstance>(null);

  const load = useCallback(
    async (m: DiscoveryMode, replace: boolean) => {
      setLoading(true);
      setError(null);
      setLoadError(null);
      try {
        const res = await get<DiscoveryResponseDto>(`/v1/discovery?mode=${m}&limit=10`);
        setExplanation(res.explanation);
        setCards((prev) => {
          const base = replace ? [] : prev;
          const have = new Set(base.map((card) => card.userId));
          return [...base, ...res.cards.filter((card) => !seen.current.has(card.userId) && !have.has(card.userId))];
        });
        // Fewer than a full page means there is nobody else to fetch right now.
        setExhausted(res.cards.length < 10);
      } catch (err) {
        const suspended = err instanceof ApiError && err.code === 'account_suspended';
        setLoadError({ suspended, message: errorMessage(err) });
        if (suspended) setExhausted(true);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    seen.current.clear();
    setCards([]);
    void load(mode, true);
  }, [mode, load]);

  // Someone reported or blocked from this deck disappears from it straight away.
  useEffect(
    () =>
      onPersonHidden((userId) => {
        seen.current.add(userId);
        setCards((prev) => prev.filter((card) => card.userId !== userId));
      }),
    [],
  );

  const current = cards[0];

  async function decide(action: 'like' | 'pass') {
    if (!current || acting) return;
    setActing(true);
    setError(null);
    setNote(null);
    try {
      const res = await post<SwipeResultDto>('/v1/swipes', { targetId: current.userId, action });
      seen.current.add(current.userId);
      haptic(res.matched ? 'success' : 'light');
      if (res.matched && res.match) {
        markMatchShown(res.match.matchId);
        setMatch(res.match);
      }
      // If they had liked you, they're no longer waiting in "Likes you" (nothing to change when nobody is).
      if (likeCount > 0) void qc.invalidateQueries({ queryKey: keys.likes });
      const rest = cards.slice(1);
      setCards(rest);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      if (rest.length < 3 && !exhausted) void load(mode, false);
    } catch (err) {
      // Someone who has since become unavailable (blocked, hidden, paused) is skipped.
      if (err instanceof ApiError && err.status === 404) {
        seen.current.add(current.userId);
        setCards((prev) => prev.slice(1));
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setActing(false);
    }
  }

  // UNDUX: bring back the newest pass from the last 24 hours, at the top of the deck.
  async function undoPass() {
    if (acting) return;
    setActing(true);
    setError(null);
    setNote(null);
    try {
      const { person } = await post<UndoPassResultDto>('/v1/swipes/undo-pass');
      seen.current.delete(person.userId);
      setCards((prev) => [person, ...prev.filter((card) => card.userId !== person.userId)]);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      void qc.invalidateQueries({ queryKey: keys.likes });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'nothing_to_undo') setNote(errorMessage(err));
      else setError(errorMessage(err));
    } finally {
      setActing(false);
    }
  }

  const pendingPhotos = me.photos.every((p) => p.status !== 'approved');

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Wordmark height={22} color={c.text} />
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              {undux ? (
                <IconButton icon="undo" label="Undo your last pass" onPress={() => void undoPass()} disabled={acting} size={40} testID="undo-pass" />
              ) : null}
              <IconButton icon="info" label="How discovery works" onPress={() => setShowHow(true)} size={40} />
            </View>
          </View>
          <Segmented options={MODES} value={mode} onChange={setMode} />
          {likeCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${likeCount === 1 ? '1 person likes' : `${likeCount} people like`} you. ${
                likes.data?.unlocked ? 'See who' : 'Find out more'
              }`}
              onPress={() => router.push('/likes')}
              testID="likes-row"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                paddingVertical: spacing.sm,
                paddingHorizontal: spacing.md,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              <Icon name="heart" size={18} color={c.primaryText} />
              <View style={{ flex: 1 }}>
                <Text>{likeCount === 1 ? '1 person likes you' : `${likeCount} people like you`}</Text>
                <Text variant="secondary" style={{ color: c.primaryText }}>
                  {likes.data?.unlocked ? 'See who' : capabilities?.features.premium ? 'See who with UNDUX' : 'More'}
                </Text>
              </View>
              <Icon name="forward" size={18} color={c.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={{ padding: spacing.xl, paddingBottom: 120, flexGrow: 1 }}>
          {pendingPhotos ? (
            <Notice tone="info">Your photo is waiting for review. Until it is approved, other people can’t see you.</Notice>
          ) : null}
          {!me.profile?.visible ? (
            <Notice tone="warning">Your profile is hidden, so nobody new will see you. You can change this in Privacy.</Notice>
          ) : null}
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {note ? <Notice tone="info">{note}</Notice> : null}
          {current ? (
            <Animated.View key={current.userId} entering={FadeInDown.duration(260)}>
              <PersonCard person={current} />
              <Button
                label={`Report ${current.displayName}`}
                kind="ghost"
                icon="flag"
                onPress={() =>
                  router.push({ pathname: '/report', params: { userId: current.userId, name: current.displayName, context: 'profile' } })
                }
                style={{ marginTop: spacing.lg, alignSelf: 'flex-start' }}
              />
            </Animated.View>
          ) : loading ? (
            <Loading />
          ) : loadError ? (
            <Animated.View entering={FadeIn} style={{ flex: 1, justifyContent: 'center', gap: spacing.lg, paddingVertical: spacing.xxxl }}>
              <Text variant="displayS">{loadError.suspended ? 'Your account is suspended' : 'Discovery didn’t load'}</Text>
              <Text muted>{loadError.message}</Text>
              {loadError.suspended ? (
                <>
                  <Text muted>
                    While it is suspended you are hidden from discovery and can’t send messages. We emailed you the reason. You can
                    still change your settings, download your data or delete your account.
                  </Text>
                  <Button label="Go to your account" kind="secondary" onPress={() => router.push('/you')} />
                </>
              ) : (
                <Button label="Try again" kind="secondary" onPress={() => load(mode, true)} />
              )}
            </Animated.View>
          ) : (
            <Animated.View entering={FadeIn} style={{ flex: 1, justifyContent: 'center', gap: spacing.lg, paddingVertical: spacing.xxxl }}>
              <Text variant="displayS">You’re all caught up</Text>
              <Text muted>
                {mode === 'compatibility'
                  ? 'You’ve seen everyone who fits your preferences right now. New people join every day.'
                  : 'Nobody else fits both your preferences and theirs right now.'}
              </Text>
              {mode === 'compatibility' ? <Button label="Try Random" kind="secondary" icon="shuffle" onPress={() => setMode('random')} /> : null}
              <Button label="Widen your preferences" kind="secondary" onPress={() => router.push('/settings/preferences')} />
              <Button label="Check again" kind="ghost" onPress={() => load(mode, true)} />
            </Animated.View>
          )}
        </ScrollView>

        {current ? (
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              flexDirection: 'row',
              gap: spacing.md,
              paddingHorizontal: spacing.xl,
              paddingVertical: spacing.md,
              backgroundColor: c.background,
              borderTopWidth: 1,
              borderTopColor: c.border,
            }}
          >
            <Button label="Pass" kind="secondary" icon="close" onPress={() => decide('pass')} disabled={acting} style={{ flex: 1 }} testID="pass" />
            <Button label="Like" icon="heart" onPress={() => decide('like')} disabled={acting} style={{ flex: 1 }} testID="like" />
          </View>
        ) : null}
      </View>

      <Sheet visible={showHow} onClose={() => setShowHow(false)} title="How discovery works">
        <Text style={{ marginBottom: spacing.md }}>{explanation}</Text>
        <Text muted style={{ marginBottom: spacing.md }}>
          Everyone you see has passed an age check and has a photo approved by our team. Filters work both ways: you
          only see people whose preferences you also fit. Passing on someone hides them for 30 days
          {undux ? ' (with UNDUX you can undo passes from the last 24 hours with the arrow at the top)' : ''}.
        </Text>
        <Button label="Got it" onPress={() => setShowHow(false)} />
        <Button
          label="Read more"
          kind="ghost"
          onPress={() => {
            setShowHow(false);
            router.push('/settings/how-discovery-works');
          }}
          style={{ marginTop: spacing.sm }}
          testID="how-discovery-more"
        />
      </Sheet>

      {match ? <MatchMoment match={match} onClose={() => setMatch(null)} /> : null}
    </SafeAreaView>
  );
}
