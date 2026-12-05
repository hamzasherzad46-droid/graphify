import { randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  ConnectInput,
  formatConnectCode,
  type ConnectionPersonDto,
  type ConnectionsDto,
  type ConnectResultDto,
  type MutualCardDto,
  type MutualsResponseDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { HttpError } from '../errors';
import { isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { signMediaUrl } from '../media/signing';
import { loadPersonCards } from '../people';
import { eligibleCandidatesSql } from '../discovery/eligibility';
import { scoreCandidate } from '../discovery/scoring';
import { loadViewer } from '../discovery/candidates';
import { audit } from '../audit';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Unanswered requests one person can have out at once. */
const MAX_PENDING_OUT = 50;
const MAX_CONNECTIONS = 1000;
const MUTUALS_LIMIT = 30;

export const MUTUALS_EXPLANATION =
  'Mutuals shows people who are connected to one or more of your connections but not to you, and who match your filters while you match theirs. People you share more connections with come first, then the best fits. Your likes stay private: nobody is told unless they like you too. A connection is only named, or used to introduce people, if they keep “Show me as a mutual connection” on.';

function newCode(): string {
  return Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
}

/** Returns the member's code, creating one the first time. */
export async function codeFor(db: Queryable, userId: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await db.query<{ code: string }>(`select code from connect_codes where user_id = $1`, [userId]);
    if (existing.rows[0]) return existing.rows[0].code;
    // Does nothing if the member got a code meanwhile or (very rarely) the code is taken.
    await db.query(`insert into connect_codes (user_id, code) values ($1, $2) on conflict do nothing`, [userId, newCode()]);
  }
  throw new Error('could not allocate a connect code');
}

interface PersonRow {
  user_id: string;
  display_name: string | null;
  city: string | null;
  thumb: string | null;
  status: 'pending' | 'accepted';
  requested_by: string;
  created_at: Date;
  accepted_at: Date | null;
}

export function registerMutualsRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, pubsub } = deps;
  const link = (code: string) => `${config.publicApiUrl}/connect/${code}`;

  function toPerson(r: PersonRow): ConnectionPersonDto {
    return {
      userId: r.user_id,
      displayName: r.display_name ?? 'UNDO member',
      city: r.city,
      thumbUrl: r.thumb ? signMediaUrl(config.publicApiUrl, config.appSecret, r.thumb) : null,
      since: (r.accepted_at ?? r.created_at).toISOString(),
    };
  }

  /** Connections and requests involving `userId`, with the other person's name and photo. */
  async function rows(db: Queryable, userId: string, otherId?: string): Promise<PersonRow[]> {
    const { rows } = await db.query<PersonRow>(
      `select o.id as user_id, p.display_name, p.city, c.status, c.requested_by, c.created_at, c.accepted_at,
              (select ph.thumb_key from photos ph
                where ph.user_id = o.id and ph.moderation_status = 'approved' order by ph.position limit 1) as thumb
         from connections c
         join users o on o.id = case when c.user_low = $1 then c.user_high else c.user_low end
         left join profiles p on p.user_id = o.id
        where $1 in (c.user_low, c.user_high) and o.status = 'active'
          ${otherId ? 'and o.id = $2' : ''}
        order by coalesce(c.accepted_at, c.created_at) desc`,
      otherId ? [userId, otherId] : [userId],
    );
    return rows;
  }

  async function notify(...userIds: string[]) {
    for (const id of userIds) await pubsub.publish(id, { kind: 'event', event: { type: 'connections.changed' } });
  }

  app.get('/v1/connections', { preHandler: guards.onboarded }, async (req): Promise<ConnectionsDto> => {
    const auth = authOf(req);
    const code = await codeFor(pool, auth.userId);
    const all = await rows(pool, auth.userId);
    return {
      code: formatConnectCode(code),
      link: link(code),
      connections: all.filter((r) => r.status === 'accepted').map(toPerson),
      incoming: all.filter((r) => r.status === 'pending' && r.requested_by !== auth.userId).map(toPerson),
      outgoing: all.filter((r) => r.status === 'pending' && r.requested_by === auth.userId).map(toPerson),
    };
  });

  app.post('/v1/connections/code/reset', { preHandler: guards.onboarded }, async (req) => {
    const auth = authOf(req);
    await limiter.hit('connect-code-reset', auth.userId, 10, 86_400);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      const res = await pool.query(
        `insert into connect_codes (user_id, code) values ($1, $2)
         on conflict (user_id) do update set code = excluded.code, created_at = now()`,
        [auth.userId, code],
      ).catch((err: { code?: string }) => {
        if (err.code === '23505') return null; // that code is someone else's: try another
        throw err;
      });
      if (res) return { code: formatConnectCode(code), link: link(code) };
    }
    throw new Error('could not allocate a connect code');
  });

  app.post('/v1/connections', { preHandler: guards.onboarded }, async (req): Promise<ConnectResultDto> => {
    const auth = authOf(req);
    // Every attempt counts, so codes cannot be guessed by trying many.
    await limiter.hit('connect-attempt', auth.userId, 30, 3600);
    const { code } = parse(ConnectInput, req.body);
    const notFound = () => new HttpError(404, 'code_not_found', 'Nobody has that code. Check it with them and try again.');

    const owner = await pool.query<{ user_id: string; email: string }>(
      `select k.user_id, u.email from connect_codes k join users u on u.id = k.user_id
        where k.code = $1 and u.status = 'active'
          and not exists (select 1 from blocks b
                           where (b.blocker_id = $2 and b.blocked_id = k.user_id)
                              or (b.blocker_id = k.user_id and b.blocked_id = $2))`,
      [code, auth.userId],
    );
    const target = owner.rows[0];
    if (!target) throw notFound();
    if (target.user_id === auth.userId) throw new HttpError(400, 'own_code', 'That’s your own code. Share it with people you know.');

    const status = await withTransaction(pool, async (db) => {
      await db.query(
        `select pg_advisory_xact_lock(hashtextextended('connect:' || least($1::text, $2::text) || greatest($1::text, $2::text), 0))`,
        [auth.userId, target.user_id],
      );
      const existing = await db.query<{ status: 'pending' | 'accepted'; requested_by: string }>(
        `select status, requested_by from connections
          where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)`,
        [auth.userId, target.user_id],
      );
      const row = existing.rows[0];
      if (row?.status === 'accepted') throw new HttpError(409, 'already_connected', 'You’re already connected.');
      if (row?.requested_by === auth.userId) return 'requested' as const;

      const counts = await db.query<{ connected: number; pending: number }>(
        `select count(*) filter (where status = 'accepted')::int as connected,
                count(*) filter (where status = 'pending' and requested_by = $1)::int as pending
           from connections where $1 in (user_low, user_high)`,
        [auth.userId],
      );
      if (counts.rows[0]!.connected >= MAX_CONNECTIONS) {
        throw new HttpError(409, 'connection_limit', `You can have up to ${MAX_CONNECTIONS} connections.`);
      }
      // They already asked you: sending your own request accepts theirs.
      const demoAccepts = config.demoAccountsLikeBack && /^demo.*@undo\.test$/.test(target.email);
      if (row || demoAccepts) {
        await db.query(
          `insert into connections (user_low, user_high, requested_by, status, accepted_at)
           values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1, 'accepted', now())
           on conflict (user_low, user_high) do update set status = 'accepted', accepted_at = now()`,
          [auth.userId, target.user_id],
        );
        return 'connected' as const;
      }
      if (counts.rows[0]!.pending >= MAX_PENDING_OUT) {
        throw new HttpError(429, 'too_many_requests', 'You have a lot of unanswered requests. Wait for some answers first.');
      }
      await db.query(
        `insert into connections (user_low, user_high, requested_by) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1)`,
        [auth.userId, target.user_id],
      );
      return 'requested' as const;
    });

    await audit(pool, {
      actorKind: 'user',
      actorId: auth.userId,
      action: status === 'connected' ? 'connection.accepted' : 'connection.requested',
      targetKind: 'user',
      targetId: target.user_id,
    });
    await notify(auth.userId, target.user_id);
    const person = (await rows(pool, auth.userId, target.user_id))[0]!;
    return { status, person: toPerson(person) };
  });

  app.post<{ Params: { userId: string } }>(
    '/v1/connections/:userId/accept',
    { preHandler: guards.onboarded },
    async (req): Promise<ConnectionPersonDto> => {
      const auth = authOf(req);
      const other = req.params.userId;
      if (!isUuid(other)) throw new HttpError(404, 'not_found', 'That request no longer exists.');
      const { rowCount } = await pool.query(
        `update connections set status = 'accepted', accepted_at = now()
          where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)
            and status = 'pending' and requested_by = $2`,
        [auth.userId, other],
      );
      if (!rowCount) throw new HttpError(404, 'not_found', 'That request no longer exists.');
      await audit(pool, { actorKind: 'user', actorId: auth.userId, action: 'connection.accepted', targetKind: 'user', targetId: other });
      await notify(auth.userId, other);
      return toPerson((await rows(pool, auth.userId, other))[0]!);
    },
  );

  // Declines a request, cancels your own, or removes a connection. The other person is not told
  // beyond the connection disappearing from their list.
  app.delete<{ Params: { userId: string } }>('/v1/connections/:userId', { preHandler: guards.onboarded }, async (req, reply) => {
    const auth = authOf(req);
    const other = req.params.userId;
    if (isUuid(other)) {
      const { rowCount } = await pool.query(
        `delete from connections where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)`,
        [auth.userId, other],
      );
      if (rowCount) {
        await audit(pool, { actorKind: 'user', actorId: auth.userId, action: 'connection.removed', targetKind: 'user', targetId: other });
        await notify(auth.userId, other);
      }
    }
    reply.code(204);
  });

  app.get('/v1/mutuals', { preHandler: guards.onboarded }, async (req): Promise<MutualsResponseDto> => {
    const auth = authOf(req);
    await limiter.hit('mutuals', auth.userId, 120, 3600);

    // Friends of friends, through connections who allow being a shared connection.
    const fof = await pool.query<{ person: string; bridges: string[]; connection_count: number }>(
      `with mine as (
         select case when c.user_low = $1 then c.user_high else c.user_low end as friend
           from connections c where $1 in (c.user_low, c.user_high) and c.status = 'accepted'
       ),
       bridges as (
         select m.friend from mine m
           join users bu on bu.id = m.friend and bu.status = 'active'
           left join privacy_settings bps on bps.user_id = m.friend
          where coalesce(bps.mutuals_visibility, 'connections') = 'connections'
       ),
       reach as (
         select case when c.user_low = b.friend then c.user_high else c.user_low end as person, b.friend as bridge
           from bridges b
           join connections c on b.friend in (c.user_low, c.user_high) and c.status = 'accepted'
       )
       select r.person, array_agg(distinct r.bridge) as bridges, (select count(*) from mine)::int as connection_count
         from reach r
        where r.person <> $1 and r.person not in (select friend from mine)
        group by r.person`,
      [auth.userId],
    );
    let connectionCount = fof.rows[0]?.connection_count;
    if (connectionCount === undefined) {
      const c = await pool.query<{ n: number }>(
        `select count(*)::int as n from connections where $1 in (user_low, user_high) and status = 'accepted'`,
        [auth.userId],
      );
      connectionCount = c.rows[0]!.n;
    }
    if (fof.rows.length === 0) return { explanation: MUTUALS_EXPLANATION, connectionCount, cards: [] };

    const bridgesOf = new Map(fof.rows.map((r) => [r.person, r.bridges]));
    const viewer = await loadViewer(pool, auth.userId);
    const { rows: eligible } = await pool.query<{
      id: string;
      last_active_at: Date;
      intent: MutualCardDto['intent'];
      relationship_goal: MutualCardDto['relationshipGoal'];
      languages: string[];
      interests: string[];
      km: number | null;
      their_max_distance_km: number;
    }>(eligibleCandidatesSql({
      excludeMySwipes: true,
      sensitiveFilters: config.sensitive.enabled,
      extraWhere: 'and c.id = any($2::uuid[])',
    }), [
      auth.userId,
      [...bridgesOf.keys()],
    ]);

    const ranked = eligible
      .map((r) => ({
        id: r.id,
        bridges: bridgesOf.get(r.id) ?? [],
        ...scoreCandidate(viewer, {
          intent: r.intent,
          relationshipGoal: r.relationship_goal,
          languages: r.languages,
          interests: r.interests,
          km: r.km,
          maxDistanceKm: Math.min(viewer.maxDistanceKm, r.their_max_distance_km),
          lastActiveAt: r.last_active_at,
        }),
      }))
      .sort((a, b) => b.bridges.length - a.bridges.length || b.score - a.score)
      .slice(0, MUTUALS_LIMIT);

    const allBridges = [...new Set(ranked.flatMap((r) => r.bridges))];
    const names = await pool.query<{ user_id: string; display_name: string }>(
      `select user_id, display_name from profiles where user_id = any($1::uuid[])`,
      [allBridges],
    );
    const nameOf = new Map(names.rows.map((n) => [n.user_id, n.display_name]));
    const cards = await loadPersonCards(pool, config, auth.userId, ranked.map((r) => r.id));
    const result: MutualCardDto[] = [];
    for (const r of ranked) {
      const card = cards.get(r.id);
      if (!card) continue;
      const mutualNames = r.bridges.map((b) => nameOf.get(b)).filter((n): n is string => !!n).sort().slice(0, 3);
      const n = r.bridges.length;
      const who = mutualNames.length ? `: ${joinNames(mutualNames, n)}` : '';
      result.push({
        ...card,
        mutualCount: n,
        mutualNames,
        reasons: [`${n} mutual connection${n === 1 ? '' : 's'}${who}`, ...r.reasons].slice(0, 3),
        sharedInterests: r.sharedInterests,
      });
    }
    return { explanation: MUTUALS_EXPLANATION, connectionCount, cards: result };
  });
}

function joinNames(names: string[], total: number): string {
  const extra = total - names.length;
  if (extra > 0) return `${names.join(', ')} and ${extra} more`;
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
