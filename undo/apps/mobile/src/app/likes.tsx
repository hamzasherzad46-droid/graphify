import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { LikesDto, MatchDto, SwipeResultDto } from '@undo/shared';
import { ApiError, errorMessage, get, post } from '../lib/api';
import { keys } from '../lib/cache';
import { onPersonHidden } from '../lib/hidden-people';
import { markMatchShown } from '../lib/match-moments';
import { useSession } from '../lib/session';
import { Button, Header, Loading, Notice, Screen, Text } from '../ui/components';
import { goBack } from '../features/navigation';
import { PersonCard } from '../features/PersonCard';
import { MatchMoment } from '../features/MatchMoment';
import { longDate } from '../features/premium';
import { spacing } from '../ui/theme';

const people = (n: number) => (n === 1 ? '1 person likes you' : `${n} people like you`);

/** "today", "yesterday", or a date. */
function when(iso: string): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(new Date()) - day(new Date(iso))) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `on ${longDate(iso)}`;
}

/**
 * Who likes you. Everyone sees how many; UNDUX members see who, one at a time, newest first, and
 * like back (a match straight away) or pass. Likes and passes here are the same as in Discover.
 */
export default function Likes() {
  const qc = useQueryClient();
  const { capabilities } = useSession();
  const likes = useQuery({ queryKey: keys.likes, queryFn: () => get<LikesDto>('/v1/likes'), refetchOnMount: 'always' });
  // People decided on (or reported or blocked) on this screen, so they go at once.
  const [done, setDone] = useState<Set<string>>(() => new Set());
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [match, setMatch] = useState<MatchDto | null>(null);

  useEffect(() => onPersonHidden((userId) => setDone((prev) => new Set(prev).add(userId))), []);

  const data = likes.data;
  const list = (data?.people ?? []).filter((p) => !done.has(p.userId));
  const current = list[0];
  // Only people still in the server's list count as decided here (after a refresh they're gone from both).
  const decidedHere = (data?.people ?? []).filter((p) => done.has(p.userId)).length;
  const left = Math.max(0, (data?.count ?? 0) - decidedHere);

  // More than the newest LIMIT like you and those shown are all decided: fetch the next ones (once per answer).
  const refetchedFor = useRef(0);
  useEffect(() => {
    if (!data?.unlocked || current || left === 0 || likes.isFetching || refetchedFor.current === likes.dataUpdatedAt) return;
    refetchedFor.current = likes.dataUpdatedAt;
    void likes.refetch();
  }, [data?.unlocked, current, left, likes]);

  async function decide(action: 'like' | 'pass') {
    if (!current || acting) return;
    setActing(true);
    setError(null);
    try {
      const res = await post<SwipeResultDto>('/v1/swipes', { targetId: current.userId, action });
      setDone((prev) => new Set(prev).add(current.userId));
      if (res.matched && res.match) {
        markMatchShown(res.match.matchId);
        setMatch(res.match);
      }
      void qc.invalidateQueries({ queryKey: keys.conversations });
    } catch (err) {
      // No longer available (blocked, hidden, banned): skip them.
      if (err instanceof ApiError && err.status === 404) setDone((prev) => new Set(prev).add(current.userId));
      else setError(errorMessage(err));
    } finally {
      setActing(false);
    }
  }

  // Leaving: the count in Discover should reflect what was decided here.
  useEffect(() => () => void qc.invalidateQueries({ queryKey: keys.likes }), [qc]);

  const unlocked = !!data?.unlocked;
  return (
    <Screen
      footer={
        unlocked && current ? (
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <Button label="Pass" kind="secondary" icon="close" onPress={() => decide('pass')} disabled={acting} style={{ flex: 1 }} testID="likes-pass" />
            <Button label="Like back" icon="heart" onPress={() => decide('like')} disabled={acting} style={{ flex: 1 }} testID="likes-like" />
          </View>
        ) : undefined
      }
    >
      <Header title="Likes you" onBack={() => goBack('/discover')} />

      {likes.isLoading ? (
        <Loading />
      ) : likes.error || !data ? (
        <>
          <Notice tone="danger">{errorMessage(likes.error)}</Notice>
          <Button label="Try again" kind="secondary" onPress={() => void likes.refetch()} />
        </>
      ) : !unlocked ? (
        <View style={{ gap: spacing.md }} testID="likes-locked">
          <Text variant="displayS">{data.count === 0 ? 'Nobody new has liked you yet' : people(data.count)}</Text>
          {data.count > 0 && capabilities?.features.premium ? (
            <Text muted>
              With UNDUX you can see who they are, then like them back for a match straight away, or pass. Without it, keep going in
              Discover: if one of them is shown to you and you like them too, it’s a match.
            </Text>
          ) : data.count > 0 ? (
            <Text muted>Keep going in Discover: if one of them is shown to you and you like them too, it’s a match.</Text>
          ) : (
            <Text muted>When someone likes you and you haven’t decided on them yet, they’re counted here.</Text>
          )}
          {capabilities?.features.premium ? (
            <Button
              label="See UNDUX"
              kind={data.count > 0 ? 'primary' : 'secondary'}
              onPress={() => router.push({ pathname: '/premium', params: { tier: 'undux' } })}
              testID="likes-see-undux"
            />
          ) : null}
        </View>
      ) : !current ? (
        <View style={{ gap: spacing.md }} testID="likes-empty">
          <Text variant="displayS">Nobody new has liked you yet</Text>
          <Text muted>
            When someone likes you, they’ll show up here. People you’ve already liked or passed on, and people you can no longer match
            with, aren’t listed.
          </Text>
          <Button label="Back to Discover" kind="secondary" onPress={() => router.replace('/discover')} />
        </View>
      ) : (
        <View>
          <Text muted style={{ marginBottom: spacing.md }} testID="likes-count">
            {people(left)}
            {left > list.length ? ` · showing the newest ${list.length}` : ''}
          </Text>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Text variant="secondary" muted style={{ marginBottom: spacing.sm }}>
            {current.displayName} liked you {when(current.likedAt)}.
          </Text>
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
        </View>
      )}

      {match ? <MatchMoment match={match} onClose={() => setMatch(null)} /> : null}
    </Screen>
  );
}
