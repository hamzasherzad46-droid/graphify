import type { FastifyInstance } from 'fastify';
import { EVENT_RADIUS_KM, EventsQuery, GoingInput, type EventDto, type EventsDto, type WhosGoingDto } from '@undo/shared';
import type { AppDeps } from '../context';
import type { Queryable } from '../db';
import { HttpError, notFound } from '../errors';
import { parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { loadPersonCards } from '../people';
import { eligibleCandidatesSql } from '../discovery/eligibility';
import { EVENT_ID_PATTERN, EventsUnavailableError, type EventListing } from './ticketmaster';

export const EVENTS_ATTRIBUTION = 'Event listings from Ticketmaster. Tickets are sold by Ticketmaster, not UNDO.';
const UNAVAILABLE = 'Event listings aren’t answering right now. Try again in a minute.';

async function goingCounts(db: Queryable, eventIds: string[]): Promise<Map<string, number>> {
  if (!eventIds.length) return new Map();
  const { rows } = await db.query<{ event_id: string; n: number }>(
    `select g.event_id, count(*)::int as n from event_going g join users u on u.id = g.user_id
      where g.provider = 'ticketmaster' and g.event_id = any($1::text[]) and g.visible and u.status = 'active'
      group by g.event_id`,
    [eventIds],
  );
  return new Map(rows.map((r) => [r.event_id, r.n]));
}

export function registerEventRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;

  function toDto(e: EventListing, counts: Map<string, number>, mine: Map<string, boolean>): EventDto {
    return {
      id: e.id,
      provider: 'ticketmaster',
      name: e.name,
      url: e.url,
      imageUrl: e.imageUrl,
      localDate: e.localDate,
      localTime: e.localTime,
      venue: e.venue,
      city: e.city,
      distanceKm: e.distanceKm,
      genre: e.genre,
      goingCount: counts.get(e.id) ?? 0,
      mine: { going: mine.has(e.id), visible: mine.get(e.id) ?? false },
    };
  }

  // Concerts, club nights and festivals near you (or in nearby cities too), soonest first.
  app.get('/v1/irl/events', { preHandler: guards.onboarded }, async (req): Promise<EventsDto> => {
    const auth = authOf(req);
    const { scope } = parse(EventsQuery, req.query);
    if (!deps.events) {
      return { available: false, notice: 'Event listings aren’t connected on this copy of UNDO yet.', events: [], attribution: EVENTS_ATTRIBUTION };
    }
    await limiter.hit('events-hour', auth.userId, 60, 3600);
    const p = await pool.query<{ lat: number | null; lng: number | null; city: string; country_code: string }>(
      `select lat_snapped as lat, lng_snapped as lng, city, country_code from profiles where user_id = $1`,
      [auth.userId],
    );
    const me = p.rows[0]!;
    let listings: EventListing[];
    try {
      listings =
        me.lat !== null && me.lng !== null
          ? await deps.events.search({ lat: me.lat, lng: me.lng, radiusKm: EVENT_RADIUS_KM[scope] })
          : await deps.events.search({ city: me.city, countryCode: me.country_code });
    } catch (err) {
      if (err instanceof EventsUnavailableError) {
        req.log.warn({ err: err.message }, 'event search failed');
        throw new HttpError(503, 'events_unavailable', UNAVAILABLE);
      }
      throw err;
    }
    const counts = await goingCounts(pool, listings.map((e) => e.id));
    const mineRows = await pool.query<{ event_id: string; visible: boolean }>(
      `select event_id, visible from event_going where user_id = $1 and provider = 'ticketmaster' and event_id = any($2::text[])`,
      [auth.userId, listings.map((e) => e.id)],
    );
    const mine = new Map(mineRows.rows.map((r) => [r.event_id, r.visible]));
    return {
      available: true,
      notice:
        me.lat === null
          ? `Showing events in ${me.city}. Share your location in your profile to see events near you and in nearby cities.`
          : null,
      events: listings.map((e) => toDto(e, counts, mine)),
      attribution: EVENTS_ATTRIBUTION,
    };
  });

  // "I'm going", and whether others going can see you (they only see you if they show themselves too).
  app.put<{ Params: { id: string } }>('/v1/irl/events/ticketmaster/:id/going', { preHandler: guards.onboarded }, async (req): Promise<EventDto> => {
    const auth = authOf(req);
    await limiter.hit('event-going', auth.userId, 60, 3600);
    if (!deps.events || !EVENT_ID_PATTERN.test(req.params.id)) throw notFound('Event not found.');
    const input = parse(GoingInput, req.body);
    let listing: EventListing | null;
    try {
      listing = await deps.events.byId(req.params.id);
    } catch (err) {
      if (err instanceof EventsUnavailableError) throw new HttpError(503, 'events_unavailable', UNAVAILABLE);
      throw err;
    }
    if (!listing) throw notFound('Event not found.');
    if (input.going) {
      await pool.query(
        `insert into event_going (user_id, provider, event_id, name, starts_on, visible) values ($1, 'ticketmaster', $2, $3, $4, $5)
         on conflict (user_id, provider, event_id) do update set visible = excluded.visible, name = excluded.name, starts_on = excluded.starts_on`,
        [auth.userId, listing.id, listing.name, listing.localDate, input.visible],
      );
    } else {
      await pool.query(`delete from event_going where user_id = $1 and provider = 'ticketmaster' and event_id = $2`, [auth.userId, listing.id]);
    }
    const counts = await goingCounts(pool, [listing.id]);
    return toDto(listing, counts, input.going ? new Map([[listing.id, input.visible]]) : new Map());
  });

  // Who else is going: only for people going who show themselves, and only others who do too.
  app.get<{ Params: { id: string } }>('/v1/irl/events/ticketmaster/:id/going', { preHandler: guards.onboarded }, async (req): Promise<WhosGoingDto> => {
    const auth = authOf(req);
    await limiter.hit('event-whos-going', auth.userId, 120, 3600);
    if (!EVENT_ID_PATTERN.test(req.params.id)) throw notFound('Event not found.');
    const mine = await pool.query<{ visible: boolean }>(
      `select visible from event_going where user_id = $1 and provider = 'ticketmaster' and event_id = $2`,
      [auth.userId, req.params.id],
    );
    if (!mine.rows[0]?.visible) return { visibleToYou: false, people: [] };
    const { rows } = await pool.query<{ user_id: string }>(
      `select g.user_id from event_going g
         join users u on u.id = g.user_id
         join profiles p on p.user_id = u.id
        where g.provider = 'ticketmaster' and g.event_id = $2 and g.visible and g.user_id <> $1
          and u.status = 'active' and p.visible
          and not exists (select 1 from blocks b
                           where (b.blocker_id = $1 and b.blocked_id = g.user_id) or (b.blocker_id = g.user_id and b.blocked_id = $1))
        order by g.created_at limit 100`,
      [auth.userId, req.params.id],
    );
    const ids = rows.map((r) => r.user_id);
    // Who you could like from here: the same both-ways filters as Discover.
    const likeable = ids.length
      ? await pool.query<{ id: string }>(
          `select e.id from (${eligibleCandidatesSql({ excludeMySwipes: true, sensitiveFilters: config.sensitive.enabled, extraWhere: 'and c.id = any($2::uuid[])' })}) e`,
          [auth.userId, ids],
        )
      : { rows: [] as Array<{ id: string }> };
    const canLike = new Set(likeable.rows.map((r) => r.id));
    const cards = await loadPersonCards(pool, config, auth.userId, ids);
    return {
      visibleToYou: true,
      people: ids.flatMap((id) => {
        const card = cards.get(id);
        return card ? [{ ...card, canLike: canLike.has(id) }] : [];
      }),
    };
  });
}

export async function exportEvents(db: Queryable, userId: string): Promise<unknown> {
  const { rows } = await db.query(
    `select provider, event_id, name, starts_on, visible, created_at from event_going where user_id = $1 order by created_at`,
    [userId],
  );
  return rows;
}
