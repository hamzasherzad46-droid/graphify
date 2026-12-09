import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeInDown, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import type {
  DiscoveryMode,
  MatchDto,
  SwipeResultDto,
  WheelAllowanceDto,
  WheelSegmentDto,
  WheelSpinDto,
  WheelSpinResultDto,
  WheelStateDto,
} from '@undo/shared';
import { ApiError, errorMessage, get, post } from '../../lib/api';
import { keys } from '../../lib/cache';
import { useSession } from '../../lib/session';
import { onPersonHidden } from '../../lib/hidden-people';
import { markMatchShown } from '../../lib/match-moments';
import { Button, IconButton, Loading, Notice, Segmented, Text } from '../../ui/components';
import { Sheet } from '../../ui/Sheet';
import { PersonCard } from '../../features/PersonCard';
import { MatchMoment } from '../../features/MatchMoment';
import { Wheel, type WheelHandle } from '../../features/wheel/Wheel';
import { useWheelSounds } from '../../features/wheel/sounds';
import { spacing, useColors } from '../../ui/theme';

const MODES: Array<{ value: DiscoveryMode; label: string }> = [
  { value: 'compatibility', label: 'For you' },
  { value: 'random', label: 'Random' },
];

type Phase = 'idle' | 'spinning' | 'revealed' | 'empty';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The wheel turns at least this long before it starts to land (enough to reach full speed). */
const MIN_SPIN_MS = 350;

function untilText(iso: string, now: number): string {
  const mins = Math.max(1, Math.round((new Date(iso).getTime() - now) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

function zoneName(timeZone: string): string {
  return timeZone === 'Europe/London' ? 'UK time' : timeZone.replace(/_/g, ' ');
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function WheelScreen() {
  const qc = useQueryClient();
  const c = useColors();
  const { capabilities } = useSession();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const sounds = useWheelSounds();
  const wheel = useRef<WheelHandle>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const revealY = useRef(0);
  const lastHaptic = useRef(0);

  const [mode, setMode] = useState<DiscoveryMode>('compatibility');
  const [state, setState] = useState<WheelStateDto | null>(null);
  const [allowance, setAllowance] = useState<WheelAllowanceDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [segments, setSegments] = useState<WheelSegmentDto[]>([]);
  const [winner, setWinner] = useState<number | null>(null);
  const [result, setResult] = useState<WheelSpinDto | null>(null);
  const [acting, setActing] = useState(false);
  const [match, setMatch] = useState<MatchDto | null>(null);
  const [showHow, setShowHow] = useState(false);
  const [now, setNow] = useState(Date.now());
  // While a finger turns the wheel, the page doesn't scroll.
  const [turning, setTurning] = useState(false);

  const size = Math.max(220, Math.min(width - spacing.xl * 2, 360, height * 0.46));

  const showResult = useCallback((spin: WheelSpinDto, animate: boolean) => {
    setSegments(spin.segments);
    setWinner(spin.resultIndex);
    setResult(spin);
    setPhase('revealed');
    if (!animate) wheel.current?.restAt(spin.resultIndex, spin.segments.length);
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const s = await get<WheelStateDto>('/v1/wheel');
      setState(s);
      setAllowance(s.allowance);
      if (s.pending) showResult(s.pending, false);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, [showResult]);

  useEffect(() => {
    void load();
  }, [load]);

  // The allowance resets at midnight: refresh the countdown, and the allowance itself once it passes.
  useFocusEffect(
    useCallback(() => {
      const t = setInterval(() => setNow(Date.now()), 30_000);
      return () => clearInterval(t);
    }, []),
  );
  useEffect(() => {
    if (allowance && phase !== 'spinning' && new Date(allowance.resetsAt).getTime() <= now) void load();
  }, [allowance, now, phase, load]);

  // Someone reported or blocked from the reveal leaves it straight away.
  useEffect(
    () =>
      onPersonHidden((userId) => {
        setResult((r) => {
          if (r?.person.userId !== userId) return r;
          setWinner(null);
          setPhase('idle');
          return null;
        });
      }),
    [],
  );

  const playTick = sounds.tick;
  const onTick = useCallback(() => {
    playTick();
    if (Platform.OS === 'web') return;
    const t = Date.now();
    if (t - lastHaptic.current < 40) return;
    lastHaptic.current = t;
    void Haptics.selectionAsync().catch(() => undefined);
  }, [playTick]);

  /** Spins from the button, or from a flick of the wheel at `velocity` °/ms. */
  async function spin(velocity = 0) {
    if (phase === 'spinning' || !allowance || (allowance.left !== null && allowance.left <= 0)) return;
    setError(null);
    setWinner(null);
    setResult(null);
    setPhase('spinning');
    sounds.prepare();
    wheel.current?.start(velocity);
    try {
      // A short minimum spin so the wheel reaches full speed before it starts slowing down.
      const [res] = await Promise.all([
        post<WheelSpinResultDto>('/v1/wheel/spins', { mode }),
        wait(reduceMotion ? 0 : MIN_SPIN_MS),
      ]);
      setAllowance(res.allowance);
      if (!res.spin) {
        await wheel.current?.stop();
        setPhase('empty');
        return;
      }
      const spun = res.spin;
      setSegments(spun.segments);
      await wheel.current?.land(spun.resultIndex, spun.segments.length);
      showResult(spun, true);
      sounds.chime();
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      AccessibilityInfo.announceForAccessibility(
        `The wheel stopped on ${spun.segments[spun.resultIndex]?.label ?? 'someone'}: ${spun.person.displayName}, ${spun.person.age}.`,
      );
      setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, revealY.current - spacing.md), animated: !reduceMotion }), 250);
    } catch (err) {
      await wheel.current?.stop();
      setPhase('idle');
      setError(errorMessage(err));
      if (err instanceof ApiError && err.code === 'no_spins_left') void load();
    }
  }

  async function decide(action: 'like' | 'pass') {
    if (!result || acting) return;
    setActing(true);
    setError(null);
    try {
      const res = await post<SwipeResultDto>('/v1/swipes', { targetId: result.person.userId, action });
      if (Platform.OS !== 'web') {
        void (res.matched
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        ).catch(() => undefined);
      }
      if (res.matched && res.match) {
        markMatchShown(res.match.matchId);
        setMatch(res.match);
      }
      // If they had liked you, the count in Discover goes down.
      void qc.invalidateQueries({ queryKey: keys.likes });
      setResult(null);
      setWinner(null);
      setPhase('idle');
      scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setResult(null);
        setWinner(null);
        setPhase('idle');
        setError(`${result.person.displayName} is no longer available. Spin again.`);
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setActing(false);
    }
  }

  const spinRef = useRef(spin);
  spinRef.current = spin;
  const onFlick = useCallback((velocity: number) => void spinRef.current(velocity), []);

  if (!state || !allowance) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
        {loadError ? (
          <View style={{ flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.lg }}>
            <Text variant="displayS">The wheel didn’t load</Text>
            <Text muted>{loadError}</Text>
            <Button label="Try again" kind="secondary" onPress={load} />
          </View>
        ) : (
          <Loading />
        )}
      </SafeAreaView>
    );
  }

  const spinning = phase === 'spinning';
  // UNDUX has no daily limit: `left` is null.
  const outOfSpins = allowance.left !== null && allowance.left <= 0;
  const spinLabel = spinning ? 'Spinning…' : outOfSpins ? 'No spins left today' : phase === 'revealed' ? 'Spin again' : 'Spin';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Text variant="displayS" accessibilityRole="header" style={{ flex: 1 }}>
              Discovery Wheel
            </Text>
            <IconButton
              icon={sounds.muted ? 'mute' : 'sound'}
              label={sounds.muted ? 'Turn wheel sounds on' : 'Turn wheel sounds off'}
              onPress={() => sounds.setMuted(!sounds.muted)}
              size={40}
            />
            <IconButton icon="info" label="How the wheel works" onPress={() => setShowHow(true)} size={40} />
          </View>
          <Segmented options={MODES} value={mode} onChange={(m) => !spinning && setMode(m)} />
        </View>

        <ScrollView
          ref={scrollRef}
          scrollEnabled={!turning}
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: result ? 120 : spacing.xxl, alignItems: 'center', gap: spacing.lg }}
        >
          <Text muted style={{ alignSelf: 'stretch', textAlign: 'center' }} testID="spins-left">
            {allowance.left === null
              ? 'Unlimited spins with UNDUX'
              : outOfSpins
                ? `You’ve used today’s ${allowance.daily} spins.`
                : `${allowance.left} of ${allowance.daily} spins left today`}
          </Text>

          <Wheel
            ref={wheel}
            size={size}
            segments={segments}
            winner={winner}
            canSpin={!spinning && !outOfSpins}
            onTick={onTick}
            onFlick={onFlick}
            onDragging={setTurning}
          />

          <Button
            label={spinLabel}
            icon={outOfSpins ? undefined : 'wheel'}
            onPress={() => void spin()}
            disabled={spinning || outOfSpins}
            style={{ alignSelf: 'stretch' }}
            testID="spin"
          />

          {!spinning && !outOfSpins && !result ? (
            <Text variant="secondary" muted style={{ textAlign: 'center', marginTop: -spacing.sm }}>
              Or flick the wheel
            </Text>
          ) : null}
          {outOfSpins ? (
            <Text muted style={{ textAlign: 'center' }} testID="spins-reset">
              They come back at {clock(allowance.resetsAt)} (in {untilText(allowance.resetsAt, now)}).
            </Text>
          ) : null}
          {outOfSpins && capabilities?.features.premium ? (
            <Button
              label={allowance.tier === 'plus' ? 'Unlimited spins with UNDUX' : 'More spins with UNDO+ or UNDUX'}
              kind="ghost"
              onPress={() => router.push('/premium')}
              testID="wheel-premium"
            />
          ) : null}
          {error ? (
            <View style={{ alignSelf: 'stretch' }}>
              <Notice tone="danger">{error}</Notice>
            </View>
          ) : null}

          {phase === 'empty' ? (
            <Animated.View entering={FadeIn} style={{ alignSelf: 'stretch', gap: spacing.md }}>
              <Text variant="displayS">Nobody to spin for right now</Text>
              <Text muted>
                {mode === 'compatibility'
                  ? 'You’ve seen everyone who fits your preferences. That spin wasn’t counted.'
                  : 'Nobody else fits both your preferences and theirs right now. That spin wasn’t counted.'}
              </Text>
              <Button label="Widen your preferences" kind="secondary" onPress={() => router.push('/settings/preferences')} />
            </Animated.View>
          ) : null}

          {result ? (
            <Animated.View
              key={result.spinId}
              entering={reduceMotion ? FadeIn : FadeInDown.duration(280)}
              onLayout={(e) => {
                revealY.current = e.nativeEvent.layout.y;
              }}
              style={{ alignSelf: 'stretch', gap: spacing.md }}
              testID="wheel-reveal"
            >
              <View style={{ gap: spacing.xxs }}>
                <Text variant="displayS">It stopped on {result.person.displayName}</Text>
                <Text muted>
                  {result.mode === 'random' ? 'Random spin' : 'For you'} · landed on “{result.segments[result.resultIndex]?.label}”
                </Text>
              </View>
              <PersonCard person={result.person} />
              <Button
                label={`Report ${result.person.displayName}`}
                kind="ghost"
                icon="flag"
                onPress={() =>
                  router.push({
                    pathname: '/report',
                    params: { userId: result.person.userId, name: result.person.displayName, context: 'profile' },
                  })
                }
                style={{ alignSelf: 'flex-start' }}
              />
            </Animated.View>
          ) : null}
        </ScrollView>

        {result ? (
          <Animated.View
            entering={reduceMotion ? undefined : SlideInDown.duration(240)}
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
            <Button label="Pass" kind="secondary" icon="close" onPress={() => decide('pass')} disabled={acting} style={{ flex: 1 }} testID="wheel-pass" />
            <Button label="Like" icon="heart" onPress={() => decide('like')} disabled={acting} style={{ flex: 1 }} testID="wheel-like" />
          </Animated.View>
        ) : null}
      </View>

      <Sheet visible={showHow} onClose={() => setShowHow(false)} title="How the wheel works">
        <Text style={{ marginBottom: spacing.md }}>{state.explanations[mode]}</Text>
        <Text muted style={{ marginBottom: spacing.md }}>
          Who the wheel stops on is decided by our server when you spin (tap Spin or flick the wheel); the animation then
          turns to that result, so how hard you flick doesn’t change who it stops on.{' '}
          {allowance.daily === null
            ? `With UNDUX there’s no daily limit on spins (${allowance.freeDaily} a day without). To stop automated use, everyone can spin at most ${allowance.perHour} times an hour.`
            : `${
                allowance.tier === 'plus'
                  ? `With UNDO+ you get ${allowance.daily} spins a day (${allowance.freeDaily} without)`
                  : `You get ${allowance.daily} free spins a day`
              }, and they come back at midnight, ${zoneName(allowance.timeZone)}.`}{' '}
          {capabilities?.features.premium
            ? 'Spins can’t be bought one at a time; UNDO+ raises the number you get each day, and UNDUX removes the daily limit.'
            : 'Spins can’t be bought.'}{' '}
          A spin when nobody fits isn’t counted.
        </Text>
        <Text muted style={{ marginBottom: spacing.md }}>
          Everyone on the wheel has passed an age check and has a photo approved by our team, and fits your filters while you
          fit theirs. Liking someone from the wheel works the same as in Discover: if they like you too, it’s a match.
        </Text>
        <Button label="Got it" onPress={() => setShowHow(false)} />
        <Button
          label="How discovery works"
          kind="ghost"
          onPress={() => {
            setShowHow(false);
            router.push('/settings/how-discovery-works');
          }}
          style={{ marginTop: spacing.sm }}
        />
      </Sheet>

      {match ? <MatchMoment match={match} onClose={() => setMatch(null)} /> : null}
    </SafeAreaView>
  );
}
