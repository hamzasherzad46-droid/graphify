import type { FastifyInstance } from 'fastify';
import { SwipeInput, type MatchDto, type MatchOrigin, type SwipeResultDto } from '@undo/shared';
import type { AppDeps } from '../context';
import { displayNameOf, inBackground, matchNotice, notify } from '../push/notify';
import { withTransaction, type Queryable } from '../db';
import { HttpError, notFound } from '../errors';
import { isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { loadPersonCards } from '../people';
import { eligibleCandidatesSql } from '../discovery/eligibility';
import { audit } from '../audit';
import { purgeDeletedMedia } from '../media/purge';

export interface MatchRecord {
  matchId: string;
  conversationId: string;
  matchedAt: Date;
  userA: string;
  userB: string;
  origin: MatchOrigin;
}

/**
 * Serialises everything that can match or unmatch two people (likes, intros, blind dates, Right
 * Now), so two of them at once can never make two matches. Call inside a transaction.
 */
export async function lockPair(db: Queryable, a: string, b: string): Promise<void> {
  await db.query(
    `select pg_advisory_xact_lock(hashtextextended(least($1::text, $2::text) || ':' || greatest($1::text, $2::text), 0))`,
    [a, b],
  );
}

/** Creates the match, its conversation and both memberships. Call inside a transaction, after lockPair. */
export async function createMatch(db: Queryable, a: string, b: string, origin: MatchOrigin): Promise<MatchRecord> {
  const m = await db.query<{ id: string; created_at: Date }>(
    `insert into matches (user_low, user_high, origin) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $3)
     returning id, created_at`,
    [a, b, origin],
  );
  const match = m.rows[0]!;
  const c = await db.query<{ id: string }>(`insert into conversations (match_id) values ($1) returning id`, [match.id]);
  const conversationId = c.rows[0]!.id;
  await db.query(`insert into conversation_members (conversation_id, user_id) values ($1, $2), ($1, $3)`, [conversationId, a, b]);
  return { matchId: match.id, conversationId, matchedAt: match.created_at, userA: a, userB: b, origin };
}

/**
 * Whether two people could be matched by a friend's intro or a meetup: both accounts active and
 * verified with a profile, no block either way, not already matched, and neither unmatched the other.
 * (Likes, the blind date pool and Right Now also apply both people's discovery filters.)
 */
export async function pairCanMatch(db: Queryable, a: string, b: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(
    `select (select count(*) from users u join profiles p on p.user_id = u.id
              where u.id in ($1, $2) and u.status = 'active'
                and u.email_verified_at is not null and u.age_verified_at is not null) = 2
        and not exists (select 1 from blocks
                         where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1))
        and not exists (select 1 from matches
                         where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid))
        and not exists (select 1 from swipes
                         where ((actor_id = $1 and target_id = $2) or (actor_id = $2 and target_id = $1))
                           and action = 'unmatched') as ok`,
    [a, b],
  );
  return rows[0]?.ok ?? false;
}

/** Tells both people about a new match (each gets their own view of the other person). */
export async function publishMatchCreated(deps: AppDeps, match: MatchRecord): Promise<Map<string, MatchDto>> {
  const views = new Map<string, MatchDto>();
  for (const userId of [match.userA, match.userB]) {
    const dto = await matchDtoFor(deps.pool, deps, userId, match);
    if (!dto) continue;
    views.set(userId, dto);
    await deps.pubsub.publish(userId, { kind: 'event', event: { type: 'match.created', match: dto } });
  }
  return views;
}

/** Builds the MatchDto each side of a match sees (the "other" person differs). */
export async function matchDtoFor(
  db: Queryable,
  deps: AppDeps,
  viewerId: string,
  match: MatchRecord,
): Promise<MatchDto | null> {
  const otherId = match.userA === viewerId ? match.userB : match.userA;
  const cards = await loadPersonCards(db, deps.config, viewerId, [otherId]);
  const other = cards.get(otherId);
  if (!other) return null;
  return {
    matchId: match.matchId,
    conversationId: match.conversationId,
    matchedAt: match.matchedAt.toISOString(),
    origin: match.origin,
    other,
  };
}

/**
 * Deletes a match (and with it the conversation and messages) and tells both people.
 * Callers record why (unmatch, block, ban).
 */
export async function removeMatchBetween(db: Queryable, a: string, b: string): Promise<MatchRecord | null> {
  const { rows } = await db.query<{ id: string; created_at: Date; origin: MatchOrigin; conversation_id: string | null }>(
    `delete from matches m
      where m.user_low = least($1::uuid, $2::uuid) and m.user_high = greatest($1::uuid, $2::uuid)
      returning m.id, m.created_at, m.origin,
                (select c.id from conversations c where c.match_id = m.id) as conversation_id`,
    [a, b],
  );
  const r = rows[0];
  if (!r) return null;
  return { matchId: r.id, conversationId: r.conversation_id ?? '', matchedAt: r.created_at, userA: a, userB: b, origin: r.origin };
}

export const DEMO_GREETING =
  'Hi! I’m a demo account on this test copy, not a real person. You can try sending messages and photos here.';

export async function publishMatchRemoved(deps: AppDeps, m: MatchRecord): Promise<void> {
  for (const userId of [m.userA, m.userB]) {
    await deps.pubsub.publish(userId, {
      kind: 'event',
      event: { type: 'match.removed', matchId: m.matchId, conversationId: m.conversationId },
    });
  }
  // Photos sent in the conversation were queued for deletion when it was removed. Delete the
  // files now rather than at the next minute's run (which retries anything that fails here).
  await purgeDeletedMedia(deps.pool, deps.storage).catch(() => undefined);
}

export function registerMatchingRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, pubsub } = deps;

  app.post('/v1/swipes', { preHandler: guards.onboarded }, async (req): Promise<SwipeResultDto> => {
    const auth = authOf(req);
    await limiter.hit('swipe-minute', auth.userId, 60, 60);
    await limiter.hit('swipe-day', auth.userId, 1000, 86_400);
    const { targetId, action } = parse(SwipeInput, req.body);
    if (targetId === auth.userId) throw new HttpError(400, 'invalid_target', 'You cannot swipe on yourself.');

    const created = await withTransaction(pool, async (db) => {
      // Serialise the two people's swipes on each other so simultaneous likes create one match.
      await lockPair(db, auth.userId, targetId);

      const prior = await db.query<{ action: string }>(
        `select action from swipes where actor_id = $1 and target_id = $2`,
        [auth.userId, targetId],
      );
      const priorAction = prior.rows[0]?.action;
      if (priorAction === 'like' || priorAction === 'unmatched') {
        // Already decided: repeating a like (or swiping after an unmatch) changes nothing.
        return { matched: false as const, match: null };
      }

      const eligible = await db.query(
        `${eligibleCandidatesSql({ excludeMySwipes: false, sensitiveFilters: config.sensitive.enabled, extraWhere: 'and c.id = $2' })}`,
        [auth.userId, targetId],
      );
      if (!eligible.rows[0]) throw notFound('This person is no longer available.');

      await db.query(
        `insert into swipes (actor_id, target_id, action) values ($1, $2, $3)
         on conflict (actor_id, target_id) do update set action = excluded.action, created_at = now()`,
        [auth.userId, targetId, action],
      );
      if (action === 'pass') return { matched: false as const, match: null };

      if (deps.config.demoAccountsLikeBack) {
        // Development only (production refuses the setting): a seeded demo account likes back, so
        // one person can try matching and chatting. Earlier passes or unmatches are left alone.
        await db.query(
          `insert into swipes (actor_id, target_id, action)
           select $1, $2, 'like' from users where id = $1 and email like 'demo%@undo.test'
           on conflict (actor_id, target_id) do nothing`,
          [targetId, auth.userId],
        );
      }

      const reciprocal = await db.query(
        `select 1 from swipes where actor_id = $1 and target_id = $2 and action = 'like'`,
        [targetId, auth.userId],
      );
      if (!reciprocal.rows[0]) return { matched: false as const, match: null };

      const record = await createMatch(db, auth.userId, targetId, 'swipe');
      const conversationId = record.conversationId;
      if (deps.config.demoAccountsLikeBack) {
        // Development only, like the like-back above: a demo account says hello, saying plainly
        // that it is a demo, so one person can also try receiving a message and sending photos
        // (which need a reply first). Not when either of them uses Voice First: a text hello
        // would skip the voice-note opener that is there to be tried.
        const hello = await db.query(
          `insert into messages (conversation_id, sender_id, client_id, body)
           select $1, u.id, gen_random_uuid(), $3 from users u
            where u.id = $2 and u.email like 'demo%@undo.test'
              and not exists (select 1 from privacy_settings ps
                               where ps.user_id in ($2, $4) and ps.voice_messages = 'voice_first')
           returning id`,
          [conversationId, targetId, DEMO_GREETING, auth.userId],
        );
        if (hello.rows[0]) await db.query(`update conversations set last_message_at = now() where id = $1`, [conversationId]);
      }
      return { matched: true as const, match: record };
    });

    if (!created.matched) return { matched: false, match: null };
    const mine = await matchDtoFor(pool, deps, auth.userId, created.match);
    const theirs = await matchDtoFor(pool, deps, targetId, created.match);
    if (theirs) await pubsub.publish(targetId, { kind: 'event', event: { type: 'match.created', match: theirs } });
    if (mine) await pubsub.publish(auth.userId, { kind: 'event', event: { type: 'match.created', match: mine } });
    // The person who liked first may not be in the app: tell them on their devices.
    const conversationId = created.match.conversationId;
    inBackground(
      async () => notify(deps, targetId, matchNotice(conversationId, await displayNameOf(deps, auth.userId))),
      req.log,
      'Match notification failed',
    );
    return { matched: true, match: mine };
  });

  app.delete<{ Params: { id: string } }>('/v1/matches/:id', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    if (!isUuid(req.params.id)) throw notFound('Match not found.');
    const removed = await withTransaction(pool, async (db) => {
      const { rows } = await db.query<{ user_low: string; user_high: string }>(
        `select user_low, user_high from matches where id = $1 and $2 in (user_low, user_high) for update`,
        [req.params.id, auth.userId],
      );
      const m = rows[0];
      if (!m) throw notFound('Match not found.');
      const otherId = m.user_low === auth.userId ? m.user_high : m.user_low;
      const record = await removeMatchBetween(db, auth.userId, otherId);
      // Neither person is shown to the other again.
      await db.query(
        `insert into swipes (actor_id, target_id, action) values ($1, $2, 'unmatched')
         on conflict (actor_id, target_id) do update set action = 'unmatched', created_at = now()`,
        [auth.userId, otherId],
      );
      await audit(db, {
        actorKind: 'user',
        actorId: auth.userId,
        action: 'match.unmatched',
        targetKind: 'match',
        targetId: req.params.id,
      });
      return record;
    });
    if (removed) await publishMatchRemoved(deps, removed);
    reply.code(204);
  });
}
