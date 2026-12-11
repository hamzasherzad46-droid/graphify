import {
  BLIND_REVEAL_AFTER_MINUTES,
  type CheckInDto,
  type MeetupDto,
  type MeetVibe,
  type RightNowIntent,
  type VenueDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import type { Queryable } from '../db';
import { PlacesUnavailableError } from '../places/provider';

/** After this many failed tries, the app suggests picking a busy public place instead. */
const MAX_VENUE_ATTEMPTS = 5;

export interface MeetupRow {
  id: string;
  match_id: string;
  conversation_id: string;
  kind: 'blind_date' | 'right_now';
  user_low: string;
  user_high: string;
  starts_at: Date;
  vibe: MeetVibe | RightNowIntent;
  area: string;
  lat: number;
  lng: number;
  venue: VenueDto | null;
  venue_status: 'pending' | 'found' | 'none';
  venue_attempts: number;
  low_reveal_at: Date | null;
  high_reveal_at: Date | null;
  introduced_by: string | null;
}

const MEETUP_COLUMNS = `mu.id, mu.match_id, c.id as conversation_id, mu.kind, mu.user_low, mu.user_high, mu.starts_at, mu.vibe,
  mu.area, mu.lat, mu.lng, mu.venue, mu.venue_status, mu.venue_attempts, mu.low_reveal_at, mu.high_reveal_at,
  (select p.display_name from intros i join profiles p on p.user_id = i.matchmaker_id where i.id = mu.intro_id) as introduced_by`;

export async function loadMeetupByConversation(db: Queryable, conversationId: string): Promise<MeetupRow | null> {
  const { rows } = await db.query<MeetupRow>(
    `select ${MEETUP_COLUMNS} from conversations c join meetups mu on mu.match_id = c.match_id where c.id = $1`,
    [conversationId],
  );
  return rows[0] ?? null;
}

export async function loadMeetup(db: Queryable, meetupId: string): Promise<MeetupRow | null> {
  const { rows } = await db.query<MeetupRow>(
    `select ${MEETUP_COLUMNS} from meetups mu join conversations c on c.match_id = mu.match_id where mu.id = $1`,
    [meetupId],
  );
  return rows[0] ?? null;
}

/** Emergency numbers we are sure of; elsewhere the app says "your local emergency number". */
const EU_112 = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'NO', 'CH', 'LI',
]);
const EMERGENCY: Record<string, string> = { GB: '999', US: '911', CA: '911', AU: '000', NZ: '111' };

export function emergencyNumberFor(countryCode: string | null | undefined): string | null {
  const cc = (countryCode ?? '').toUpperCase();
  return EMERGENCY[cc] ?? (EU_112.has(cc) ? '112' : null);
}

export function revealOpensAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() + BLIND_REVEAL_AFTER_MINUTES * 60_000);
}

export interface CheckInRow {
  id: string;
  contact_name: string;
  check_in_at: Date;
  status: CheckInDto['status'];
  check_on_me_at: Date | null;
}

export function toCheckInDto(r: CheckInRow): CheckInDto {
  return {
    id: r.id,
    contactName: r.contact_name,
    checkInAt: r.check_in_at.toISOString(),
    status: r.status,
    checkOnMeAt: r.check_on_me_at?.toISOString() ?? null,
  };
}

/** The meetup as `viewerId` sees it. */
export async function meetupDtoFor(db: Queryable, viewerId: string, m: MeetupRow): Promise<MeetupDto> {
  const low = m.user_low === viewerId;
  const { rows } = await db.query<CheckInRow>(
    `select ci.id, ci.contact_name, ci.check_in_at, ci.status, ci.check_on_me_at
       from safety_checkins ci
      where ci.user_id = $1 and ci.meetup_id = $2
      order by ci.created_at desc limit 1`,
    [viewerId, m.id],
  );
  const country = await db.query<{ country_code: string }>(`select country_code from profiles where user_id = $1`, [viewerId]);
  const opensAt = revealOpensAt(m.starts_at);
  const mine = low ? m.low_reveal_at : m.high_reveal_at;
  return {
    id: m.id,
    kind: m.kind,
    startsAt: m.starts_at.toISOString(),
    vibe: m.vibe,
    area: m.area,
    venue: m.venue_status === 'found' ? m.venue : null,
    venueStatus: m.venue_status,
    introducedBy: m.introduced_by,
    reveal:
      m.kind === 'blind_date'
        ? {
            opensAt: opensAt.toISOString(),
            open: Date.now() >= opensAt.getTime(),
            mine: mine !== null,
            revealed: m.low_reveal_at !== null && m.high_reveal_at !== null,
          }
        : null,
    checkIn: rows[0] ? toCheckInDto(rows[0]) : null,
    emergencyNumber: emergencyNumberFor(country.rows[0]?.country_code),
  };
}

export async function publishMeetupUpdated(deps: Pick<AppDeps, 'pubsub'>, m: Pick<MeetupRow, 'match_id' | 'conversation_id' | 'user_low' | 'user_high'>): Promise<void> {
  for (const userId of [m.user_low, m.user_high]) {
    await deps.pubsub.publish(userId, {
      kind: 'event',
      event: { type: 'meetup.updated', matchId: m.match_id, conversationId: m.conversation_id },
    });
  }
}

/**
 * Looks for a public venue near the meeting point and saves the nearest one. When the service
 * doesn't answer, it is tried again by the minute job, a few times, before giving up.
 */
export async function findVenue(deps: Pick<AppDeps, 'pool' | 'pubsub' | 'places'>, meetupId: string, log: { warn: (obj: unknown, msg: string) => void }): Promise<void> {
  const m = await loadMeetup(deps.pool, meetupId);
  if (!m || m.venue_status !== 'pending') return;
  let venue: VenueDto | null = null;
  let status: 'found' | 'none' | 'pending' = 'none';
  if (deps.places?.venues) {
    try {
      const venues = await deps.places.venuesNear(m.lat, m.lng, m.vibe, (why) =>
        log.warn({ err: why, meetupId }, 'venue search used its backup service'),
      );
      venue = venues[0] ?? null;
      status = venue ? 'found' : 'none';
    } catch (err) {
      if (!(err instanceof PlacesUnavailableError)) throw err;
      log.warn({ err: err.message, meetupId }, 'venue search failed');
      status = m.venue_attempts + 1 >= MAX_VENUE_ATTEMPTS ? 'none' : 'pending';
    }
  }
  await deps.pool.query(
    `update meetups set venue = $2, venue_status = $3, venue_attempts = venue_attempts + 1 where id = $1 and venue_status = 'pending'`,
    [m.id, venue ? JSON.stringify(venue) : null, status],
  );
  if (status !== 'pending') await publishMeetupUpdated(deps, m);
}

/** Tries again for meetups still waiting for a venue (the service didn't answer earlier). */
export async function retryPendingVenues(deps: Pick<AppDeps, 'pool' | 'pubsub' | 'places'>, log: { warn: (obj: unknown, msg: string) => void }): Promise<void> {
  const { rows } = await deps.pool.query<{ id: string }>(
    `select id from meetups where venue_status = 'pending' and created_at < now() - interval '1 minute' order by created_at limit 10`,
  );
  for (const r of rows) await findVenue(deps, r.id, log);
}

export async function exportMeetups(db: Queryable, userId: string): Promise<unknown> {
  const pool = await db.query(`select window_start, window_end, vibe, area, lat, lng, created_at from blind_pool where user_id = $1`, [userId]);
  const meetups = await db.query(
    `select kind, starts_at, vibe, area, venue, created_at,
            case when user_low = $1 then low_reveal_at else high_reveal_at end as my_reveal_at
       from meetups where $1 in (user_low, user_high) order by created_at`,
    [userId],
  );
  return { blindDatePool: pool.rows[0] ?? null, meetups: meetups.rows };
}
