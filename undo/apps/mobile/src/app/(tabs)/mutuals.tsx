import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConnectionsDto, MatchDto, MutualCardDto, MutualsResponseDto, SwipeResultDto } from '@undo/shared';
import { ApiError, errorMessage, get, post } from '../../lib/api';
import { keys } from '../../lib/cache';
import { onPersonHidden } from '../../lib/hidden-people';
import { markMatchShown } from '../../lib/match-moments';
import { useRealtimeEvent } from '../../lib/realtime';
import { Button, IconButton, Loading, Notice, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { PersonCard } from '../../features/PersonCard';
import { MatchMoment } from '../../features/MatchMoment';
import { radii, spacing, useColors } from '../../ui/theme';

export default function Mutuals() {
  const c = useColors();
  const qc = useQueryClient();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const list = useQuery({ queryKey: keys.mutuals, queryFn: () => get<MutualsResponseDto>('/v1/mutuals') });
  const conns = useQuery({ queryKey: keys.connections, queryFn: () => get<ConnectionsDto>('/v1/connections') });
  const [decided, setDecided] = useState<Set<string>>(new Set());
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [match, setMatch] = useState<MatchDto | null>(null);
  const [showHow, setShowHow] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void qc.invalidateQueries({ queryKey: keys.mutuals });
      void qc.invalidateQueries({ queryKey: keys.connections });
    }, [qc]),
  );
  useRealtimeEvent((e) => {
    if (e.type === 'connections.changed') {
      void qc.invalidateQueries({ queryKey: keys.connections });
      void qc.invalidateQueries({ queryKey: keys.mutuals });
    }
  });
  useEffect(
    () =>
      onPersonHidden((userId) => {
        setDecided((s) => new Set(s).add(userId));
      }),
    [],
  );

  const cards = (list.data?.cards ?? []).filter((x) => !decided.has(x.userId));
  const current: MutualCardDto | undefined = cards[0];
  const incoming = conns.data?.incoming.length ?? 0;

  async function decide(action: 'like' | 'pass') {
    if (!current || acting) return;
    setActing(true);
    setError(null);
    try {
      const res = await post<SwipeResultDto>('/v1/swipes', { targetId: current.userId, action });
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
      setDecided((s) => new Set(s).add(current.userId));
      // If they had liked you, the count in Discover goes down.
      void qc.invalidateQueries({ queryKey: keys.likes });
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setDecided((s) => new Set(s).add(current.userId));
      else setError(errorMessage(err));
    } finally {
      setActing(false);
    }
  }

  const noConnections = list.data?.connectionCount === 0;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="displayS" accessibilityRole="header" style={{ flex: 1 }}>
            Mutuals
          </Text>
          <IconButton icon="info" label="How Mutuals works" onPress={() => setShowHow(true)} size={40} />
          <Button
            label={incoming ? `Connections (${incoming} new)` : 'Connections'}
            kind={incoming ? 'primary' : 'secondary'}
            icon="people"
            onPress={() => router.push('/connections')}
            style={{ minHeight: 40, paddingHorizontal: spacing.md }}
            testID="open-connections"
          />
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={{ padding: spacing.xl, paddingBottom: 120, flexGrow: 1 }}>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {list.error ? (
            <View style={{ gap: spacing.md }}>
              <Notice tone="danger">{errorMessage(list.error)}</Notice>
              <Button label="Try again" kind="secondary" onPress={() => list.refetch()} />
            </View>
          ) : !list.data ? (
            <Loading />
          ) : noConnections ? (
            <Animated.View entering={FadeIn} style={{ flex: 1, justifyContent: 'center', gap: spacing.lg, paddingVertical: spacing.xxl }}>
              <Icon name="people" size={48} color={c.primaryText} />
              <Text variant="displayS">Meet people through people you know</Text>
              <Text muted>
                Connect with friends who use UNDO by swapping codes. Then you’ll see people they know, with the friends you have in
                common, and they’ll see people you know.
              </Text>
              <Button label="Add or share a code" icon="people" onPress={() => router.push('/connections')} testID="start-connections" />
            </Animated.View>
          ) : current ? (
            <Animated.View key={current.userId} entering={FadeInDown.duration(260)} style={{ gap: spacing.md }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.sm,
                  backgroundColor: c.surface,
                  borderRadius: radii.card,
                  borderWidth: 1,
                  borderColor: c.border,
                  padding: spacing.md,
                }}
                testID="mutual-banner"
              >
                <Icon name="people" size={22} color={c.primaryText} />
                <Text variant="title" style={{ flex: 1 }}>
                  {current.reasons[0]}
                </Text>
              </View>
              <PersonCard person={current} />
              <Button
                label={`Report ${current.displayName}`}
                kind="ghost"
                icon="flag"
                onPress={() =>
                  router.push({ pathname: '/report', params: { userId: current.userId, name: current.displayName, context: 'profile' } })
                }
                style={{ alignSelf: 'flex-start' }}
              />
            </Animated.View>
          ) : (
            <Animated.View entering={FadeIn} style={{ flex: 1, justifyContent: 'center', gap: spacing.lg, paddingVertical: spacing.xxl }}>
              <Text variant="displayS">No one new through your connections</Text>
              <Text muted>
                You have {list.data.connectionCount} connection{list.data.connectionCount === 1 ? '' : 's'}. Everyone they know who fits
                your preferences (and whose preferences you fit) has been shown. More connections means more people here.
              </Text>
              <Button label="Add connections" icon="people" kind="secondary" onPress={() => router.push('/connections')} />
              <Button label="Check again" kind="ghost" onPress={() => list.refetch()} />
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
            <Button label="Pass" kind="secondary" icon="close" onPress={() => decide('pass')} disabled={acting} style={{ flex: 1 }} testID="mutual-pass" />
            <Button label="Like" icon="heart" onPress={() => decide('like')} disabled={acting} style={{ flex: 1 }} testID="mutual-like" />
          </View>
        ) : null}
      </View>

      <Sheet visible={showHow} onClose={() => setShowHow(false)} title="How Mutuals works">
        <Text style={{ marginBottom: spacing.md }}>{list.data?.explanation}</Text>
        <Text muted style={{ marginBottom: spacing.md }}>
          Connections are made only by swapping codes with people you know, and nothing happens until they accept. Finding friends
          from your phone’s contacts isn’t available: it needs verified phone numbers, which this version doesn’t have.
        </Text>
        <Button label="Got it" onPress={() => setShowHow(false)} />
      </Sheet>

      {match ? <MatchMoment match={match} onClose={() => setMatch(null)} /> : null}
    </SafeAreaView>
  );
}
