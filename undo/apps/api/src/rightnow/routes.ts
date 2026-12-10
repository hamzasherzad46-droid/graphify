import type { FastifyInstance } from 'fastify';
import {
  RIGHT_NOW_RADIUS_KM,
  RightNowAnswerInput,
  RightNowInput,
  RightNowRequestInput,
  snapLocation,
  type IntentTag,
  type RightNowIntent,
  type RightNowMatchResultDto,
  type RightNowPersonDto,
  type RightNowRequestDto,
  type RightNowStateDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { isVerifiedPerson, NOT_VERIFIED_MESSAGE } from '../age/verified';
import { eligibleCandidatesSql } from '../discovery/eligibility';
import { loadPersonCards } from '../people';
import { createMatch, lockPair, pairCanMatch, publishMatchCreated } from '../matching/routes';
import { inBackground, notifyLater, type Notice } from '../push/notify';
import { findVenue } from '../meetups/service';

const KM = (lat1: string, lng1: string, lat2: string, lng2: string) => `
  2 * 6371.0088 * asin(least(1, sqrt(
    power(sin(radians(${lat2} - ${lat1}) / 2), 2) +
    cos(radians(${lat1})) * cos(radians(${lat2})) * power(sin(radians(${lng2} - ${lng1}) / 2), 2))))`;

/**
 * People available now, for the same thing, close by: within RIGHT_NOW_RADIUS_KM of where you are
 * now, and passing both people's discovery filters (gender, age, tags, distance, blocks, passes).
 * Parameters: $1 = viewer, $2 = viewer's intent, $3/$4 = viewer's snapped point, $5 = dev stand-in counts.
 */
function nearbySql(sensitiveFilters: boolean, extraWhere = ''): string {
  return `
    select e.id, rn.ends_at, ${KM('rn.lat', 'rn.lng', '$3', '$4')} as km
      from (${eligibleCandidatesSql({ excludeMySwipes: true, sensitiveFilters })}) e
      join right_now rn on rn.user_id = e.id
     where rn.intent = $2 and rn.ends_at > now()
       and ${KM('rn.lat', 'rn.lng', '$3', '$4')} <= ${RIGHT_NOW_RADIUS_KM}
       and exists (select 1 from age_checks ac
                    where ac.user_id = e.id and ac.status = 'passed'
                      and (ac.provider = 'stripe_identity' or ($5 and ac.provider = 'development')))
       ${extraWhere}`;
}

function requestNotice(): Notice {
  return {
    topic: 'matches',
    detailed: { title: 'Right Now', body: 'Someone nearby wants to meet now. Take a look.' },
    discreet: { title: 'UNDO', body: 'You have something new' },
    url: '/right-now',
    tag: 'right-now',
  };
}

function meetNotice(conversationId: string): Notice {
  return {
    topic: 'matches',
    detailed: { title: 'Right Now: it’s on', body: 'You both said yes. Open UNDO for a public place to meet.' },
    discreet: { title: 'UNDO', body: 'You have a new match' },
    url: `/chat/${conversationId}`,
    tag: `right-now-${conversationId}`,
  };
}

interface Mine {
  intent: RightNowIntent;
  lat: number;
  lng: number;
  ends_at: Date;
}

async function mineOf(db: Queryable, userId: string): Promise<Mine | null> {
  const { rows } = await db.query<Mine>(`select intent, lat, lng, ends_at from right_now where user_id = $1 and ends_at > now()`, [userId]);
  return rows[0] ?? null;
}

export async function rightNowStateFor(db: Queryable, deps: AppDeps, userId: string): Promise<RightNowStateDto> {
  const { config } = deps;
  const verified = await isVerifiedPerson(db, config, userId);
  const profile = await db.query<{ intents: IntentTag[] }>(`select intents from profiles where user_id = $1`, [userId]);
  const casualAllowed = profile.rows[0]?.intents.includes('casual') ?? false;
  const mine = await mineOf(db, userId);

  let people: RightNowPersonDto[] = [];
  if (mine && verified) {
    const { rows } = await db.query<{ id: string; ends_at: Date; km: number }>(
      `${nearbySql(config.sensitive.enabled)} order by km limit 30`,
      [userId, mine.intent, mine.lat, mine.lng, config.env !== 'production'],
    );
    const requested = await db.query<{ to_id: string }>(
      `select to_id from right_now_requests where from_id = $1 and answer is distinct from 'accepted' and expires_at > now()`,
      [userId],
    );
    const asked = new Set(requested.rows.map((r) => r.to_id));
    const cards = await loadPersonCards(db, config, userId, rows.map((r) => r.id));
    people = rows.flatMap((r) => {
      const card = cards.get(r.id);
      return card ? [{ ...card, requested: asked.has(r.id), endsAt: r.ends_at.toISOString() }] : [];
    });
  }

  // Requests to you from people who are still available and still fit.
  let incoming: RightNowRequestDto[] = [];
  if (mine && verified) {
    const { rows } = await db.query<{ id: string; intent: RightNowIntent; expires_at: Date }>(
      `select q.from_id as id, q.intent, q.expires_at
         from right_now_requests q
        where q.to_id = $1 and q.answer is null and q.expires_at > now() and q.intent = $2
          and q.from_id in (select n.id from (${nearbySql(config.sensitive.enabled)}) n)
        order by q.created_at desc limit 20`,
      [userId, mine.intent, mine.lat, mine.lng, config.env !== 'production'],
    );
    const cards = await loadPersonCards(db, config, userId, rows.map((r) => r.id));
    incoming = rows.flatMap((r) => {
      const card = cards.get(r.id);
      return card ? [{ from: card, intent: r.intent, expiresAt: r.expires_at.toISOString() }] : [];
    });
  }
  return {
    verified,
    casualAllowed,
    mine: mine ? { intent: mine.intent, endsAt: mine.ends_at.toISOString() } : null,
    people,
    incoming,
  };
}

export function registerRightNowRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, pubsub } = deps;
  const changed = async (...userIds: string[]) => {
    for (const id of userIds) await pubsub.publish(id, { kind: 'event', event: { type: 'right_now.changed' } });
  };

  app.get('/v1/right-now', { preHandler: guards.onboarded }, async (req): Promise<RightNowStateDto> => {
    const auth = authOf(req);
    await limiter.hit('right-now-view', auth.userId, 120, 3600);
    return rightNowStateFor(pool, deps, auth.userId);
  });

  // Available now, for 1 to 4 hours, for one thing. Ends by itself.
  app.put('/v1/right-now', { preHandler: guards.onboarded }, async (req): Promise<RightNowStateDto> => {
    const auth = authOf(req);
    await limiter.hit('right-now-on', auth.userId, 20, 86_400);
    const input = parse(RightNowInput, req.body);
    if (!(await isVerifiedPerson(pool, config, auth.userId))) throw forbidden('not_verified', NOT_VERIFIED_MESSAGE);
    const profile = await pool.query<{ intents: IntentTag[]; lat: number | null; lng: number | null }>(
      `select intents, lat_snapped as lat, lng_snapped as lng from profiles where user_id = $1`,
      [auth.userId],
    );
    const p = profile.rows[0]!;
    if (input.intent === 'casual' && !p.intents.includes('casual')) {
      throw forbidden('casual_tag_needed', 'Casual is for people with the Casual tag on their profile.');
    }
    // Exact coordinates never reach the database: snapped to about 1 km first.
    const point = input.location ? snapLocation(input.location.lat, input.location.lng) : p.lat !== null && p.lng !== null ? { lat: p.lat, lng: p.lng } : null;
    if (!point) throw badRequest('location_needed', 'Share your location so we can show people nearby.');
    await withTransaction(pool, async (db) => {
      const before = await mineOf(db, auth.userId);
      await db.query(
        `insert into right_now (user_id, intent, lat, lng, started_at, ends_at)
         values ($1, $2, $3, $4, now(), now() + make_interval(hours => $5))
         on conflict (user_id) do update set intent = excluded.intent, lat = excluded.lat, lng = excluded.lng,
           started_at = excluded.started_at, ends_at = excluded.ends_at`,
        [auth.userId, input.intent, point.lat, point.lng, input.hours],
      );
      // Requests for something else no longer apply.
      if (before && before.intent !== input.intent) {
        await db.query(`delete from right_now_requests where (from_id = $1 or to_id = $1) and answer is null`, [auth.userId]);
      }
    });
    return rightNowStateFor(pool, deps, auth.userId);
  });

  app.delete('/v1/right-now', { preHandler: guards.onboarded }, async (req): Promise<RightNowStateDto> => {
    const auth = authOf(req);
    await pool.query(`delete from right_now where user_id = $1`, [auth.userId]);
    await pool.query(`delete from right_now_requests where (from_id = $1 or to_id = $1) and answer is null`, [auth.userId]);
    return rightNowStateFor(pool, deps, auth.userId);
  });

  /** Both said yes: match them, end Right Now for both (they're meeting), and look for a venue. */
  async function meet(log: Parameters<typeof notifyLater>[1] & { warn: (o: unknown, m: string) => void }, fromId: string, toId: string): Promise<RightNowMatchResultDto> {
    const made = await withTransaction(pool, async (db) => {
      await lockPair(db, fromId, toId);
      const a = await mineOf(db, fromId);
      const b = await mineOf(db, toId);
      if (!a || !b || a.intent !== b.intent || !(await pairCanMatch(db, fromId, toId))) return null;
      // Still nearby and still passing both people's filters.
      const fits = await db.query(nearbySql(config.sensitive.enabled, 'and e.id = $6'), [
        toId,
        b.intent,
        b.lat,
        b.lng,
        config.env !== 'production',
        fromId,
      ]);
      if (!fits.rows[0]) return null;
      const match = await createMatch(db, fromId, toId, 'right_now');
      const meetup = await db.query<{ id: string }>(
        `insert into meetups (match_id, kind, user_low, user_high, starts_at, vibe, area, lat, lng)
         values ($1, 'right_now', least($2::uuid, $3::uuid), greatest($2::uuid, $3::uuid), now(), $4, 'Between you both', $5, $6)
         returning id`,
        [match.matchId, fromId, toId, a.intent, (a.lat + b.lat) / 2, (a.lng + b.lng) / 2],
      );
      await db.query(`delete from right_now where user_id in ($1, $2)`, [fromId, toId]);
      await db.query(`delete from right_now_requests where from_id in ($1, $2) or to_id in ($1, $2)`, [fromId, toId]);
      return { match, meetupId: meetup.rows[0]!.id };
    });
    if (!made) return { matched: false, conversationId: null };
    await publishMatchCreated(deps, made.match);
    await changed(fromId, toId);
    notifyLater(deps, log, fromId, meetNotice(made.match.conversationId));
    notifyLater(deps, log, toId, meetNotice(made.match.conversationId));
    inBackground(() => findVenue(deps, made.meetupId, log), log, 'Venue search failed');
    return { matched: true, conversationId: made.match.conversationId };
  }

  // Ask someone nearby to meet. If they already asked you, that's both of you saying yes.
  app.post('/v1/right-now/requests', { preHandler: guards.onboarded }, async (req): Promise<RightNowMatchResultDto> => {
    const auth = authOf(req);
    await limiter.hit('right-now-ask-hour', auth.userId, 10, 3600);
    await limiter.hit('right-now-ask-day', auth.userId, 30, 86_400);
    const { userId } = parse(RightNowRequestInput, req.body);
    if (userId === auth.userId) throw badRequest('invalid_target', 'Choose someone else.');
    if (!(await isVerifiedPerson(pool, config, auth.userId))) throw forbidden('not_verified', NOT_VERIFIED_MESSAGE);
    const mine = await mineOf(pool, auth.userId);
    if (!mine) throw conflict('right_now_off', 'Switch on Right Now first.');
    const fits = await pool.query<{ ends_at: Date }>(nearbySql(config.sensitive.enabled, 'and e.id = $6'), [
      auth.userId,
      mine.intent,
      mine.lat,
      mine.lng,
      config.env !== 'production',
      userId,
    ]);
    const them = fits.rows[0];
    if (!them) throw notFound('This person isn’t available any more.');

    const theirs = await pool.query(
      `select 1 from right_now_requests where from_id = $1 and to_id = $2 and answer is null and expires_at > now()`,
      [userId, auth.userId],
    );
    if (theirs.rows[0]) {
      await pool.query(`update right_now_requests set answer = 'accepted', answered_at = now() where from_id = $1 and to_id = $2`, [
        userId,
        auth.userId,
      ]);
      return meet(req.log, userId, auth.userId);
    }
    const expiresAt = new Date(Math.min(mine.ends_at.getTime(), them.ends_at.getTime()));
    // A new ask replaces an old one that ran out; a decline stays declined until it runs out too.
    const { rowCount } = await pool.query(
      `insert into right_now_requests (from_id, to_id, intent, expires_at) values ($1, $2, $3, $4)
       on conflict (from_id, to_id) do update set intent = excluded.intent, created_at = now(), expires_at = excluded.expires_at,
         answer = null, answered_at = null
       where right_now_requests.expires_at <= now()`,
      [auth.userId, userId, mine.intent, expiresAt],
    );
    if (rowCount) {
      await changed(userId);
      notifyLater(deps, req.log, userId, requestNotice());
    }
    return { matched: false, conversationId: null };
  });

  app.post<{ Params: { fromId: string } }>('/v1/right-now/requests/:fromId/answer', { preHandler: guards.onboarded }, async (req): Promise<RightNowMatchResultDto> => {
    const auth = authOf(req);
    await limiter.hit('right-now-answer', auth.userId, 60, 3600);
    if (!isUuid(req.params.fromId)) throw notFound('Request not found.');
    const { answer } = parse(RightNowAnswerInput, req.body);
    const { rows } = await pool.query(
      `update right_now_requests set answer = $3, answered_at = now()
        where from_id = $1 and to_id = $2 and answer is null and expires_at > now()
        returning from_id`,
      [req.params.fromId, auth.userId, answer === 'accept' ? 'accepted' : 'declined'],
    );
    if (!rows[0]) throw notFound('This request has ended.');
    // A decline is never shown: to them, the request just runs out.
    if (answer === 'decline') {
      await changed(auth.userId);
      return { matched: false, conversationId: null };
    }
    const result = await meet(req.log, req.params.fromId, auth.userId);
    if (!result.matched) throw conflict('right_now_ended', 'They’re not available any more.');
    return result;
  });
}

export async function exportRightNow(db: Queryable, userId: string): Promise<unknown> {
  const now = await db.query(`select intent, lat, lng, started_at, ends_at from right_now where user_id = $1`, [userId]);
  const asked = await db.query(
    `select to_id as asked, intent, created_at, expires_at from right_now_requests where from_id = $1 order by created_at`,
    [userId],
  );
  return { available: now.rows[0] ?? null, requestsSent: asked.rows };
}
