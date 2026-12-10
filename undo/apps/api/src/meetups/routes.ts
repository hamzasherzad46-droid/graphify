import type { FastifyInstance } from 'fastify';
import {
  BLIND_MAX_AREA_KM,
  BLIND_MAX_DAYS_AHEAD,
  BLIND_MIN_OVERLAP_HOURS,
  BlindPoolInput,
  type BlindDateStateDto,
  type BlindJoinResultDto,
  type MeetupDto,
  type MeetVibe,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { isVerifiedPerson, NOT_VERIFIED_MESSAGE } from '../age/verified';
import { eligibleCandidatesSql } from '../discovery/eligibility';
import { createMatch, lockPair, pairCanMatch, publishMatchCreated, type MatchRecord } from '../matching/routes';
import { membershipOf } from '../messaging/routes';
import { inBackground, notifyLater, type Notice } from '../push/notify';
import { findVenue, loadMeetupByConversation, meetupDtoFor, publishMeetupUpdated, revealOpensAt } from './service';

const HOUR = 3_600_000;
/** Blind dates someone can have coming up at once. */
const MAX_UPCOMING_BLIND_DATES = 3;

const KM_SQL = (lat1: string, lng1: string, lat2: string, lng2: string) => `
  2 * 6371.0088 * asin(least(1, sqrt(
    power(sin(radians(${lat2} - ${lat1}) / 2), 2) +
    cos(radians(${lat1})) * cos(radians(${lat2})) * power(sin(radians(${lng2} - ${lng1}) / 2), 2))))`;

export function blindDateNotice(conversationId: string): Notice {
  return {
    topic: 'matches',
    detailed: { title: 'You have a blind date', body: 'No photos until after. Open UNDO for the time and a public place to meet.' },
    discreet: { title: 'UNDO', body: 'You have a new match' },
    url: `/chat/${conversationId}`,
    tag: `blind-${conversationId}`,
  };
}

/** The date's start: the shared window's first half hour, at least an hour from now. */
export function blindStart(windowStart: Date, windowEnd: Date, now = Date.now()): Date | null {
  const earliest = Math.max(windowStart.getTime(), now + HOUR);
  const rounded = Math.ceil(earliest / (30 * 60_000)) * 30 * 60_000;
  const start = rounded + BLIND_MIN_OVERLAP_HOURS * HOUR <= windowEnd.getTime() ? rounded : earliest;
  return start + BLIND_MIN_OVERLAP_HOURS * HOUR <= windowEnd.getTime() ? new Date(start) : null;
}

/** "Between Shoreditch and Hackney", or the area both chose. */
export function meetingAreaLabel(a: string, b: string): string {
  if (a === b) return a;
  const first = (s: string) => s.split(',')[0]!.trim();
  if (first(a) === first(b)) return first(a);
  const label = `Between ${first(a)} and ${first(b)}`;
  return label.length > 80 ? `${label.slice(0, 79).trimEnd()}…` : label;
}

export async function blindStateFor(db: Queryable, deps: AppDeps, userId: string): Promise<BlindDateStateDto> {
  const verified = await isVerifiedPerson(db, deps.config, userId);
  const entry = await db.query<{ window_start: Date; window_end: Date; vibe: MeetVibe; area: string }>(
    `select window_start, window_end, vibe, area from blind_pool where user_id = $1`,
    [userId],
  );
  const dates = await db.query<{
    conversation_id: string;
    starts_at: Date;
    vibe: MeetVibe;
    area: string;
    other_name: string | null;
    revealed: boolean;
  }>(
    `select c.id as conversation_id, mu.starts_at, mu.vibe, mu.area, p.display_name as other_name,
            (mu.low_reveal_at is not null and mu.high_reveal_at is not null) as revealed
       from meetups mu
       join conversations c on c.match_id = mu.match_id
       left join profiles p on p.user_id = case when mu.user_low = $1 then mu.user_high else mu.user_low end
      where mu.kind = 'blind_date' and $1 in (mu.user_low, mu.user_high)
        and (mu.starts_at > now() - interval '2 days' or mu.low_reveal_at is null or mu.high_reveal_at is null)
      order by mu.starts_at`,
    [userId],
  );
  const e = entry.rows[0];
  return {
    verified,
    entry: e ? { windowStart: e.window_start.toISOString(), windowEnd: e.window_end.toISOString(), vibe: e.vibe, area: e.area } : null,
    dates: dates.rows.map((d) => ({
      conversationId: d.conversation_id,
      startsAt: d.starts_at.toISOString(),
      vibe: d.vibe,
      area: d.area,
      otherName: d.other_name ?? 'UNDO member',
      revealed: d.revealed,
    })),
  };
}

export function registerMeetupRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, pubsub } = deps;

  // The blind date or Right Now meet behind a conversation, if there is one.
  app.get<{ Params: { id: string } }>('/v1/conversations/:id/meetup', { preHandler: guards.member }, async (req): Promise<MeetupDto | null> => {
    const auth = authOf(req);
    if (!(await membershipOf(pool, auth.userId, req.params.id))) throw notFound('Conversation not found.');
    const m = await loadMeetupByConversation(pool, req.params.id);
    return m ? meetupDtoFor(pool, auth.userId, m) : null;
  });

  // Blind date: tap reveal after the date. Photos show once both have.
  app.post<{ Params: { id: string } }>('/v1/conversations/:id/meetup/reveal', { preHandler: guards.member }, async (req): Promise<MeetupDto> => {
    const auth = authOf(req);
    if (!(await membershipOf(pool, auth.userId, req.params.id))) throw notFound('Conversation not found.');
    const m = await loadMeetupByConversation(pool, req.params.id);
    if (!m || m.kind !== 'blind_date') throw notFound('This isn’t a blind date.');
    if (Date.now() < revealOpensAt(m.starts_at).getTime()) {
      throw conflict('reveal_not_open', 'Reveal opens an hour after your date starts.');
    }
    const column = m.user_low === auth.userId ? 'low_reveal_at' : 'high_reveal_at';
    await pool.query(`update meetups set ${column} = coalesce(${column}, now()) where id = $1`, [m.id]);
    const updated = (await loadMeetupByConversation(pool, req.params.id))!;
    await publishMeetupUpdated(deps, updated);
    return meetupDtoFor(pool, auth.userId, updated);
  });

  app.get('/v1/blind-date', { preHandler: guards.onboarded }, async (req): Promise<BlindDateStateDto> =>
    blindStateFor(pool, deps, authOf(req).userId),
  );

  // Join the pool (or change your entry). Matched straight away when someone fits; otherwise you
  // wait, and the next person who fits is matched with you when they join.
  app.put('/v1/blind-date/pool', { preHandler: guards.onboarded }, async (req): Promise<BlindJoinResultDto> => {
    const auth = authOf(req);
    await limiter.hit('blind-join-day', auth.userId, 20, 86_400);
    const input = parse(BlindPoolInput, req.body);
    if (!(await isVerifiedPerson(pool, config, auth.userId))) throw forbidden('not_verified', NOT_VERIFIED_MESSAGE);

    const now = Date.now();
    const windowStart = new Date(input.windowStart);
    const windowEnd = new Date(input.windowEnd);
    if (windowEnd.getTime() < now + 2 * HOUR) {
      throw badRequest('window_too_soon', 'Choose a window that ends at least 2 hours from now.', { windowEnd: 'Too soon' });
    }
    if (windowStart.getTime() > now + BLIND_MAX_DAYS_AHEAD * 86_400_000 || windowEnd.getTime() > now + (BLIND_MAX_DAYS_AHEAD + 1) * 86_400_000) {
      throw badRequest('window_too_far', `Choose a time in the next ${BLIND_MAX_DAYS_AHEAD} days.`, { windowStart: 'Too far ahead' });
    }

    let area = input.area;
    if (!area) {
      const p = await pool.query<{ lat: number | null; lng: number | null; city: string }>(
        `select lat_snapped as lat, lng_snapped as lng, city from profiles where user_id = $1`,
        [auth.userId],
      );
      const me = p.rows[0];
      if (!me || me.lat === null || me.lng === null) {
        throw badRequest('location_needed', 'Share your location in your profile, or search for an area.', { area: 'Choose an area' });
      }
      area = { label: me.city || 'Near me', lat: me.lat, lng: me.lng };
    }

    const upcoming = await pool.query<{ n: number }>(
      `select count(*)::int as n from meetups
        where kind = 'blind_date' and $1 in (user_low, user_high) and starts_at > now()`,
      [auth.userId],
    );
    if ((upcoming.rows[0]?.n ?? 0) >= MAX_UPCOMING_BLIND_DATES) {
      throw conflict('too_many_blind_dates', `You have ${MAX_UPCOMING_BLIND_DATES} blind dates coming up. Join again after one of them.`);
    }

    const result = await withTransaction(pool, async (db) => {
      // One pool, matched one join at a time, so two people are never both given the same person.
      await db.query(`select pg_advisory_xact_lock(hashtext('blind_pool'))`);
      await db.query(
        `insert into blind_pool (user_id, window_start, window_end, vibe, area, lat, lng)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (user_id) do update set window_start = excluded.window_start, window_end = excluded.window_end,
           vibe = excluded.vibe, area = excluded.area, lat = excluded.lat, lng = excluded.lng, created_at = now()`,
        [auth.userId, windowStart, windowEnd, input.vibe, area!.label, area!.lat, area!.lng],
      );
      // Someone waiting with the same vibe, an area within reach, at least an hour in common (starting
      // an hour from now or later), who passes both people's filters, isn't someone they already know
      // (a connection), and is verified.
      const candidates = await db.query<{
        id: string;
        window_start: Date;
        window_end: Date;
        area: string;
        lat: number;
        lng: number;
      }>(
        `select e.id, bp.window_start, bp.window_end, bp.area, bp.lat, bp.lng
           from (${eligibleCandidatesSql({ excludeMySwipes: true, sensitiveFilters: config.sensitive.enabled })}) e
           join blind_pool bp on bp.user_id = e.id
          where bp.vibe = $2
            and least(bp.window_end, $4::timestamptz) - greatest(bp.window_start, $3::timestamptz, now() + interval '1 hour')
                >= make_interval(hours => ${BLIND_MIN_OVERLAP_HOURS})
            and ${KM_SQL('bp.lat', 'bp.lng', '$5', '$6')} <= ${BLIND_MAX_AREA_KM}
            and not exists (select 1 from connections cn
                             where cn.user_low = least($1::uuid, e.id) and cn.user_high = greatest($1::uuid, e.id))
            and exists (select 1 from age_checks ac
                         where ac.user_id = e.id and ac.status = 'passed'
                           and (ac.provider = 'stripe_identity' or ($7 and ac.provider = 'development')))
          order by ${KM_SQL('bp.lat', 'bp.lng', '$5', '$6')}, bp.created_at
          limit 5`,
        [auth.userId, input.vibe, windowStart, windowEnd, area!.lat, area!.lng, config.env !== 'production'],
      );
      for (const other of candidates.rows) {
        const startsAt = blindStart(
          new Date(Math.max(windowStart.getTime(), other.window_start.getTime())),
          new Date(Math.min(windowEnd.getTime(), other.window_end.getTime())),
        );
        if (!startsAt) continue;
        await lockPair(db, auth.userId, other.id);
        if (!(await pairCanMatch(db, auth.userId, other.id))) continue;
        const match = await createMatch(db, auth.userId, other.id, 'blind_date');
        const meetup = await db.query<{ id: string }>(
          `insert into meetups (match_id, kind, user_low, user_high, starts_at, vibe, area, lat, lng)
           values ($1, 'blind_date', least($2::uuid, $3::uuid), greatest($2::uuid, $3::uuid), $4, $5, $6, $7, $8)
           returning id`,
          [
            match.matchId,
            auth.userId,
            other.id,
            startsAt,
            input.vibe,
            meetingAreaLabel(area!.label, other.area),
            (area!.lat + other.lat) / 2,
            (area!.lng + other.lng) / 2,
          ],
        );
        await db.query(`delete from blind_pool where user_id in ($1, $2)`, [auth.userId, other.id]);
        return { match, meetupId: meetup.rows[0]!.id };
      }
      return null;
    });

    if (result) await announceBlindDate(deps, req.log, result.match, result.meetupId, auth.userId);
    return {
      matched: result !== null,
      conversationId: result?.match.conversationId ?? null,
      state: await blindStateFor(pool, deps, auth.userId),
    };
  });

  app.delete('/v1/blind-date/pool', { preHandler: guards.onboarded }, async (req): Promise<BlindDateStateDto> => {
    const auth = authOf(req);
    await pool.query(`delete from blind_pool where user_id = $1`, [auth.userId]);
    await pubsub.publish(auth.userId, { kind: 'event', event: { type: 'blind.changed' } });
    return blindStateFor(pool, deps, auth.userId);
  });
}

/**
 * After a blind date match is committed: tell both people, notify the one who isn't looking, and
 * look for a venue in the background.
 */
export async function announceBlindDate(
  deps: AppDeps,
  log: { error: (obj: unknown, msg: string) => void; warn: (obj: unknown, msg: string) => void },
  match: MatchRecord,
  meetupId: string,
  actorId: string | null,
): Promise<void> {
  await publishMatchCreated(deps, match);
  for (const userId of [match.userA, match.userB]) {
    await deps.pubsub.publish(userId, { kind: 'event', event: { type: 'blind.changed' } });
    if (userId !== actorId) notifyLater(deps, log, userId, blindDateNotice(match.conversationId));
  }
  inBackground(() => findVenue(deps, meetupId, log), log, 'Venue search failed');
}

