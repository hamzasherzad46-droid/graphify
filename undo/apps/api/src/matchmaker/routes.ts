import type { FastifyInstance } from 'fastify';
import {
  INTRO_DAYS,
  IntroAnswerInput,
  IntroInput,
  type IntroDto,
  type IntrosDto,
  type MeetVibe,
  type MiniPersonDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { isVerifiedPerson } from '../age/verified';
import { signMediaUrl } from '../media/signing';
import { loadPersonCards } from '../people';
import { createMatch, lockPair, pairCanMatch, publishMatchCreated, type MatchRecord } from '../matching/routes';
import { displayNameOf, matchNotice, notifyLater, type Notice } from '../push/notify';
import { announceBlindDate } from '../meetups/routes';

const HOUR = 3_600_000;
/** Intros one person can have waiting at once. */
const MAX_LIVE_SENT = 30;
/** A blind date set up by a friend must be at least this far ahead, and answered 2 hours before. */
const BLIND_MIN_LEAD_HOURS = 3;
const BLIND_ANSWER_BY_HOURS = 2;
const BLIND_MAX_DAYS_AHEAD = 14;
/**
 * Someone who said no to an intro isn't asked about the same person again for this long, by
 * anyone. The new intro is quietly answered "no" for them, so the decline stays private.
 */
export const DECLINE_REMEMBERED_DAYS = 90;

/** One answer for every reason two people can't be introduced, so nothing private leaks. */
const CANT_INTRODUCE = 'You can’t introduce these two right now.';

interface IntroRow {
  id: string;
  matchmaker_id: string;
  user_low: string;
  user_high: string;
  note: string;
  blind: boolean;
  blind_starts_at: Date | null;
  blind_vibe: MeetVibe | null;
  blind_area: string | null;
  blind_lat: number | null;
  blind_lng: number | null;
  low_answer: 'accepted' | 'declined' | null;
  high_answer: 'accepted' | 'declined' | null;
  match_id: string | null;
  matched_at: Date | null;
  closed_at: Date | null;
  created_at: Date;
  expires_at: Date;
  conversation_id: string | null;
}

const INTRO_COLUMNS = `i.*, (select c.id from conversations c where c.match_id = i.match_id) as conversation_id`;

function introNotice(): Notice {
  return {
    topic: 'matches',
    detailed: { title: 'A friend introduced you', body: 'Someone you know thinks you’d click with someone. Take a look.' },
    discreet: { title: 'UNDO', body: 'You have something new' },
    url: '/intros',
    tag: 'intros',
  };
}

function introMatchedNotice(names: string): Notice {
  return {
    topic: 'matches',
    detailed: { title: 'Your intro worked', body: `${names} both said yes.` },
    discreet: { title: 'UNDO', body: 'One of your intros was answered' },
    url: '/intros',
    tag: 'intros-sent',
  };
}

function live(r: IntroRow, now = Date.now()): boolean {
  return r.matched_at === null && r.closed_at === null && r.expires_at.getTime() > now;
}

async function miniPeople(db: Queryable, deps: AppDeps, userIds: string[]): Promise<Map<string, MiniPersonDto>> {
  const { rows } = await db.query<{ user_id: string; display_name: string | null; thumb: string | null }>(
    `select u.id as user_id, p.display_name,
            (select ph.thumb_key from photos ph where ph.user_id = u.id and ph.moderation_status = 'approved'
              order by ph.position limit 1) as thumb
       from users u left join profiles p on p.user_id = u.id
      where u.id = any($1::uuid[])`,
    [userIds],
  );
  return new Map(
    rows.map((r) => [
      r.user_id,
      {
        userId: r.user_id,
        displayName: r.display_name ?? 'UNDO member',
        thumbUrl: r.thumb ? signMediaUrl(deps.config.publicApiUrl, deps.config.appSecret, r.thumb) : null,
      },
    ]),
  );
}

export async function introsFor(db: Queryable, deps: AppDeps, viewerId: string): Promise<IntrosDto> {
  const received = await db.query<IntroRow>(
    `select ${INTRO_COLUMNS} from intros i
      where $1 in (i.user_low, i.user_high)
        and (case when i.user_low = $1 then i.low_answer else i.high_answer end) is distinct from 'declined'
        and (i.matched_at is null or i.matched_at > now() - interval '7 days')
        and i.closed_at is null and (i.matched_at is not null or i.expires_at > now() - interval '2 days')
        -- Nobody across a block, and only people still here.
        and not exists (select 1 from blocks b
                         where (b.blocker_id = $1 and b.blocked_id in (i.user_low, i.user_high, i.matchmaker_id))
                            or (b.blocked_id = $1 and b.blocker_id in (i.user_low, i.user_high, i.matchmaker_id)))
        and exists (select 1 from users u where u.status = 'active'
                     and u.id = case when i.user_low = $1 then i.user_high else i.user_low end)
      order by i.created_at desc limit 50`,
    [viewerId],
  );
  const sent = await db.query<IntroRow>(
    `select ${INTRO_COLUMNS} from intros i
      where i.matchmaker_id = $1 and i.created_at > now() - interval '30 days'
      order by i.created_at desc limit 50`,
    [viewerId],
  );
  const settings = await db.query<{ allow_intros: boolean }>(`select allow_intros from privacy_settings where user_id = $1`, [viewerId]);

  const otherOf = (r: IntroRow) => (r.user_low === viewerId ? r.user_high : r.user_low);
  const cards = await loadPersonCards(db, deps.config, viewerId, received.rows.map(otherOf));
  const minis = await miniPeople(db, deps, [
    ...received.rows.map((r) => r.matchmaker_id),
    ...sent.rows.flatMap((r) => [r.user_low, r.user_high]),
  ]);
  const now = Date.now();
  const blindOf = (r: IntroRow) =>
    r.blind ? { startsAt: r.blind_starts_at!.toISOString(), vibe: r.blind_vibe!, area: r.blind_area! } : null;

  const receivedDtos: IntroDto[] = [];
  for (const r of received.rows) {
    const card = cards.get(otherOf(r));
    if (!card) continue;
    const mine = r.user_low === viewerId ? r.low_answer : r.high_answer;
    const state: IntroDto['state'] = r.matched_at ? 'matched' : !live(r, now) ? 'ended' : mine === null ? 'waiting_for_you' : 'waiting';
    receivedDtos.push({
      id: r.id,
      note: r.note,
      blind: blindOf(r),
      createdAt: r.created_at.toISOString(),
      expiresAt: r.expires_at.toISOString(),
      state,
      matchmaker: minis.get(r.matchmaker_id) ?? { userId: r.matchmaker_id, displayName: 'UNDO member', thumbUrl: null },
      // A blind intro shows no photos, before or after (the blind date keeps them hidden until both reveal).
      other: r.blind ? { ...card, photos: [], photosHidden: true } : card,
      conversationId: r.matched_at ? r.conversation_id : null,
      people: null,
    });
  }
  const sentDtos: IntroDto[] = sent.rows.map((r) => ({
    id: r.id,
    note: r.note,
    blind: blindOf(r),
    createdAt: r.created_at.toISOString(),
    expiresAt: r.expires_at.toISOString(),
    // To the friend, an intro someone declined looks the same as one still waiting, until it runs out.
    state: r.matched_at ? 'matched' : live(r, now) ? 'waiting' : 'ended',
    matchmaker: null,
    other: null,
    conversationId: null,
    people: [r.user_low, r.user_high].map((id) => minis.get(id) ?? { userId: id, displayName: 'UNDO member', thumbUrl: null }),
  }));
  return { received: receivedDtos, sent: sentDtos, allowIntros: settings.rows[0]?.allow_intros ?? true };
}

export function registerMatchmakerRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, pubsub } = deps;

  const changed = async (...userIds: string[]) => {
    for (const id of userIds) await pubsub.publish(id, { kind: 'event', event: { type: 'intros.changed' } });
  };

  app.get('/v1/intros', { preHandler: guards.onboarded }, async (req): Promise<IntrosDto> => introsFor(pool, deps, authOf(req).userId));

  // A friend introduces two of their connections, with a note on why they'd click.
  app.post('/v1/intros', { preHandler: guards.onboarded }, async (req, reply): Promise<IntrosDto> => {
    const auth = authOf(req);
    await limiter.hit('intro-day', auth.userId, 10, 86_400);
    const input = parse(IntroInput, req.body);
    if (input.userA === auth.userId || input.userB === auth.userId) {
      throw badRequest('invalid_intro', 'Choose two of your connections, not yourself.');
    }
    const [low, high] = input.userA < input.userB ? [input.userA, input.userB] : [input.userB, input.userA];

    let blind: { startsAt: Date; vibe: MeetVibe; area: { label: string; lat: number; lng: number } } | null = null;
    if (input.blind) {
      const startsAt = new Date(input.blind.startsAt);
      if (startsAt.getTime() < Date.now() + BLIND_MIN_LEAD_HOURS * HOUR) {
        throw badRequest('blind_too_soon', `Pick a time at least ${BLIND_MIN_LEAD_HOURS} hours from now, so they have time to answer.`, {
          'blind.startsAt': 'Too soon',
        });
      }
      if (startsAt.getTime() > Date.now() + BLIND_MAX_DAYS_AHEAD * 86_400_000) {
        throw badRequest('blind_too_far', `Pick a time in the next ${BLIND_MAX_DAYS_AHEAD} days.`, { 'blind.startsAt': 'Too far ahead' });
      }
      blind = { startsAt, vibe: input.blind.vibe, area: input.blind.area };
    }

    let saidNo = { low: false, high: false };
    await withTransaction(pool, async (db) => {
      await lockPair(db, low, high);
      // The friend must be connected to both.
      const connected = await db.query<{ n: number }>(
        `select count(*)::int as n from connections
          where status = 'accepted'
            and ((user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid))
              or (user_low = least($1::uuid, $3::uuid) and user_high = greatest($1::uuid, $3::uuid)))`,
        [auth.userId, low, high],
      );
      if ((connected.rows[0]?.n ?? 0) !== 2) throw forbidden('not_connected', 'You can only introduce people you’re connected with.');
      // Not already connected with each other (they know each other), and both open to intros.
      const open = await db.query<{ ok: boolean }>(
        `select not exists (select 1 from connections where user_low = $1 and user_high = $2)
            and not exists (select 1 from privacy_settings where user_id in ($1, $2) and not allow_intros) as ok`,
        [low, high],
      );
      if (!open.rows[0]?.ok || !(await pairCanMatch(db, low, high))) throw conflict('cant_introduce', CANT_INTRODUCE);
      if (blind && (!(await isVerifiedPerson(db, config, low)) || !(await isVerifiedPerson(db, config, high)))) {
        throw conflict('cant_introduce', 'A blind date needs both people to be verified. You can still introduce them without one.');
      }
      const mine = await db.query<{ total: number; same: number }>(
        `select count(*)::int as total,
                count(*) filter (where user_low = $2 and user_high = $3)::int as same
           from intros where matchmaker_id = $1 and matched_at is null and closed_at is null and expires_at > now()`,
        [auth.userId, low, high],
      );
      if ((mine.rows[0]?.same ?? 0) > 0) throw conflict('intro_exists', 'You’ve already introduced these two. Give them time to answer.');
      if ((mine.rows[0]?.total ?? 0) >= MAX_LIVE_SENT) throw conflict('too_many_intros', 'You have a lot of intros waiting. Try again once some are answered.');

      const expiresAt = new Date(
        blind
          ? Math.min(Date.now() + INTRO_DAYS * 86_400_000, blind.startsAt.getTime() - BLIND_ANSWER_BY_HOURS * HOUR)
          : Date.now() + INTRO_DAYS * 86_400_000,
      );
      const declined = await db.query<{ low: boolean; high: boolean }>(
        `select coalesce(bool_or(low_answer = 'declined'), false) as low, coalesce(bool_or(high_answer = 'declined'), false) as high
           from intros
          where user_low = $1 and user_high = $2 and created_at > now() - make_interval(days => $3)`,
        [low, high, DECLINE_REMEMBERED_DAYS],
      );
      saidNo = declined.rows[0] ?? { low: false, high: false };
      await db.query(
        `insert into intros (matchmaker_id, user_low, user_high, note, blind, blind_starts_at, blind_vibe, blind_area, blind_lat, blind_lng, expires_at,
                             low_answer, low_answered_at, high_answer, high_answered_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
                 case when $12 then 'declined' end, case when $12 then now() end,
                 case when $13 then 'declined' end, case when $13 then now() end)`,
        [
          auth.userId,
          low,
          high,
          input.note,
          blind !== null,
          blind?.startsAt ?? null,
          blind?.vibe ?? null,
          blind?.area.label ?? null,
          blind?.area.lat ?? null,
          blind?.area.lng ?? null,
          expiresAt,
          saidNo.low,
          saidNo.high,
        ],
      );
    });

    // Only the people still being asked hear about it.
    await changed(auth.userId, ...(saidNo.low ? [] : [low]), ...(saidNo.high ? [] : [high]));
    if (!saidNo.low) notifyLater(deps, req.log, low, introNotice());
    if (!saidNo.high) notifyLater(deps, req.log, high, introNotice());
    reply.code(201);
    return introsFor(pool, deps, auth.userId);
  });

  // Accept or decline, privately. When both accept, they're matched (and, for a blind date, the date is set).
  app.post<{ Params: { id: string } }>('/v1/intros/:id/answer', { preHandler: guards.onboarded }, async (req): Promise<IntrosDto> => {
    const auth = authOf(req);
    await limiter.hit('intro-answer', auth.userId, 60, 3600);
    if (!isUuid(req.params.id)) throw notFound('Intro not found.');
    const { answer } = parse(IntroAnswerInput, req.body);

    const outcome = await withTransaction(pool, async (db) => {
      const first = await db.query<IntroRow>(`select ${INTRO_COLUMNS} from intros i where i.id = $1 and $2 in (i.user_low, i.user_high)`, [
        req.params.id,
        auth.userId,
      ]);
      const peek = first.rows[0];
      if (!peek) throw notFound('Intro not found.');
      await lockPair(db, peek.user_low, peek.user_high);
      const { rows } = await db.query<IntroRow>(`select ${INTRO_COLUMNS} from intros i where i.id = $1 for update`, [req.params.id]);
      const r = rows[0]!;
      const low = r.user_low === auth.userId;
      const mine = low ? r.low_answer : r.high_answer;
      const theirs = low ? r.high_answer : r.low_answer;
      if (!live(r)) throw conflict('intro_ended', 'This intro has ended.');
      if (mine !== null) throw conflict('intro_answered', 'You’ve already answered this intro.');
      const column = low ? 'low' : 'high';
      await db.query(`update intros set ${column}_answer = $2, ${column}_answered_at = now() where id = $1`, [
        r.id,
        answer === 'accept' ? 'accepted' : 'declined',
      ]);
      if (answer === 'decline' || theirs !== 'accepted') return { intro: r, match: null, meetupId: null };

      // Both said yes. Check once more that they can still be matched.
      const blindOk =
        !r.blind ||
        ((await isVerifiedPerson(db, config, r.user_low)) && (await isVerifiedPerson(db, config, r.user_high)) && r.blind_starts_at!.getTime() > Date.now());
      if (!(await pairCanMatch(db, r.user_low, r.user_high)) || !blindOk) {
        await db.query(`update intros set closed_at = now() where id = $1`, [r.id]);
        return { intro: r, match: null, meetupId: null };
      }
      const match: MatchRecord = await createMatch(db, r.user_low, r.user_high, 'matchmaker');
      await db.query(`update intros set match_id = $2, matched_at = now() where id = $1`, [r.id, match.matchId]);
      // Other intros of the same two people have done their job.
      await db.query(
        `update intros set closed_at = now()
          where user_low = $1 and user_high = $2 and id <> $3 and matched_at is null and closed_at is null`,
        [r.user_low, r.user_high, r.id],
      );
      let meetupId: string | null = null;
      if (r.blind) {
        const m = await db.query<{ id: string }>(
          `insert into meetups (match_id, kind, user_low, user_high, starts_at, vibe, area, lat, lng, intro_id)
           values ($1, 'blind_date', $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
          [match.matchId, r.user_low, r.user_high, r.blind_starts_at, r.blind_vibe, r.blind_area, r.blind_lat, r.blind_lng, r.id],
        );
        meetupId = m.rows[0]!.id;
      }
      return { intro: r, match, meetupId };
    });

    const r = outcome.intro;
    if (!outcome.match) {
      // A decline (or a yes still waiting for the other person) is only shown to the person who answered.
      await changed(auth.userId);
      return introsFor(pool, deps, auth.userId);
    }
    if (outcome.meetupId) {
      await announceBlindDate(deps, req.log, outcome.match, outcome.meetupId, null);
    } else {
      await publishMatchCreated(deps, outcome.match);
      for (const userId of [r.user_low, r.user_high]) {
        const otherId = userId === r.user_low ? r.user_high : r.user_low;
        const name = await displayNameOf(deps, otherId);
        notifyLater(deps, req.log, userId, matchNotice(outcome.match.conversationId, name));
      }
    }
    await changed(r.user_low, r.user_high, r.matchmaker_id);
    const names = [await displayNameOf(deps, r.user_low), await displayNameOf(deps, r.user_high)].filter(Boolean).join(' and ');
    notifyLater(deps, req.log, r.matchmaker_id, introMatchedNotice(names || 'They'));
    return introsFor(pool, deps, auth.userId);
  });

  // The friend withdraws an intro that hasn't been answered by both.
  app.delete<{ Params: { id: string } }>('/v1/intros/:id', { preHandler: guards.onboarded }, async (req): Promise<IntrosDto> => {
    const auth = authOf(req);
    if (!isUuid(req.params.id)) throw notFound('Intro not found.');
    const { rows } = await pool.query<{ user_low: string; user_high: string }>(
      `update intros set closed_at = now()
        where id = $1 and matchmaker_id = $2 and matched_at is null and closed_at is null
        returning user_low, user_high`,
      [req.params.id, auth.userId],
    );
    if (!rows[0]) throw notFound('Intro not found, or it’s already over.');
    await changed(auth.userId, rows[0].user_low, rows[0].user_high);
    return introsFor(pool, deps, auth.userId);
  });
}

export async function exportIntros(db: Queryable, userId: string): Promise<unknown> {
  const { rows } = await db.query(
    `select id, matchmaker_id = $1 as made_by_me, note, blind, blind_starts_at, blind_vibe, blind_area, created_at, expires_at,
            case when user_low = $1 then low_answer when user_high = $1 then high_answer end as my_answer,
            matched_at, closed_at
       from intros where $1 in (matchmaker_id, user_low, user_high) order by created_at`,
    [userId],
  );
  return rows;
}
