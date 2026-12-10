import type { FastifyInstance } from 'fastify';
import {
  DecideJoinInput,
  GROUP_PLAN_MAX_DAYS_AHEAD,
  GROUP_PLAN_RADIUS_KM,
  GroupMessageInput,
  GroupMessagesQuery,
  GroupPlanInput,
  JoinPlanInput,
  RemoveMemberInput,
  ageOn,
  type GroupMessageDto,
  type GroupMessagesPageDto,
  type GroupPlanAudience,
  type GroupPlanDto,
  type GroupPlansDto,
  type GroupPlanStatus,
  type GroupPlanSummaryDto,
  type GroupPlanVibe,
  type IntentTag,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { containsLink, isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { signMediaUrl } from '../media/signing';
import { displayNameOf, notifyLater, type Notice } from '../push/notify';

/** Plans one person can host that haven't happened yet. */
const MAX_UPCOMING_HOSTED = 5;
/** The group chat stays open this long after the plan's start. */
const CHAT_OPEN_HOURS_AFTER = 72;

const KM = (lat1: string, lng1: string, lat2: string, lng2: string) => `
  2 * 6371.0088 * asin(least(1, sqrt(
    power(sin(radians(${lat2} - ${lat1}) / 2), 2) +
    cos(radians(${lat1})) * cos(radians(${lat2})) * power(sin(radians(${lng2} - ${lng1}) / 2), 2))))`;

/** Who a plan is for, against someone's own tags: friends, dating (relationship or casual), or both. */
export function audienceFits(audience: GroupPlanAudience, intents: IntentTag[]): boolean {
  if (audience === 'both') return true;
  if (audience === 'friends') return intents.includes('friends');
  return intents.includes('relationship') || intents.includes('casual');
}

const AUDIENCE_SQL = `(gp.audience = 'both'
  or (gp.audience = 'friends' and 'friends' = any(me.intents))
  or (gp.audience = 'dating' and me.intents && array['relationship', 'casual']::text[]))`;

interface PlanRow {
  id: string;
  host_id: string;
  title: string;
  starts_at: Date;
  area: string;
  lat: number;
  lng: number;
  address: string;
  cap: number;
  vibe: GroupPlanVibe;
  audience: GroupPlanAudience;
  cancelled_at: Date | null;
  host_name: string | null;
  host_thumb: string | null;
  going: number;
  my_status: GroupPlanStatus | null;
  km: number | null;
  unread: number;
}

/** Plans as `$1` sees them. `$2`/`$3`: the viewer's point (or null). */
const PLAN_SELECT = `
  select gp.*, hp.display_name as host_name,
         (select ph.thumb_key from photos ph where ph.user_id = gp.host_id and ph.moderation_status = 'approved'
           order by ph.position limit 1) as host_thumb,
         (select count(*)::int from group_plan_members x where x.plan_id = gp.id and x.status in ('host', 'approved')) as going,
         mine.status as my_status,
         case when $2::float8 is not null then ${KM('gp.lat', 'gp.lng', '$2::float8', '$3::float8')} end as km,
         case when mine.status in ('host', 'approved') then
           (select count(*)::int from group_messages gm
             where gm.plan_id = gp.id and gm.id > mine.last_read_id and gm.sender_id is distinct from $1
               and not exists (select 1 from blocks b where (b.blocker_id = $1 and b.blocked_id = gm.sender_id)
                                                     or (b.blocker_id = gm.sender_id and b.blocked_id = $1)))
         else 0 end as unread
    from group_plans gp
    join users hu on hu.id = gp.host_id
    left join profiles hp on hp.user_id = gp.host_id
    left join group_plan_members mine on mine.plan_id = gp.id and mine.user_id = $1`;

function planNotice(planId: string, title: string, body: string, discreet: string): Notice {
  return {
    topic: 'plans',
    detailed: { title, body },
    discreet: { title: 'UNDO', body: discreet },
    url: `/irl/plan/${planId}`,
    tag: `group-plan-${planId}`,
  };
}

function groupMessageNotice(planId: string, planTitle: string, senderName: string | null, body: string): Notice {
  return {
    topic: 'messages',
    detailed: { title: planTitle, body: `${senderName ?? 'Someone'}: ${body}` },
    discreet: { title: 'UNDO', body: 'You have a new message' },
    url: `/irl/chat/${planId}`,
    tag: `group-chat-${planId}`,
  };
}

export function registerGroupPlanRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, pubsub } = deps;
  const thumb = (key: string | null) => (key ? signMediaUrl(config.publicApiUrl, config.appSecret, key) : null);

  function summary(r: PlanRow): GroupPlanSummaryDto {
    return {
      id: r.id,
      title: r.title,
      startsAt: r.starts_at.toISOString(),
      area: r.area,
      distanceKm: r.km === null ? null : Math.max(1, Math.round(r.km)),
      cap: r.cap,
      going: r.going,
      vibe: r.vibe,
      audience: r.audience,
      host: { userId: r.host_id, displayName: r.host_name ?? 'UNDO member', thumbUrl: thumb(r.host_thumb) },
      myStatus: r.my_status,
      cancelled: r.cancelled_at !== null,
      unread: r.unread,
    };
  }

  async function viewerPoint(db: Queryable, userId: string) {
    const { rows } = await db.query<{ lat: number | null; lng: number | null; city: string; country_code: string; intents: IntentTag[] }>(
      `select lat_snapped as lat, lng_snapped as lng, city, country_code, intents from profiles where user_id = $1`,
      [userId],
    );
    return rows[0]!;
  }

  async function loadPlan(db: Queryable, viewerId: string, planId: string): Promise<PlanRow | null> {
    if (!isUuid(planId)) return null;
    const me = await viewerPoint(db, viewerId);
    const { rows } = await db.query<PlanRow>(`${PLAN_SELECT} where gp.id = $4`, [viewerId, me.lat, me.lng, planId]);
    return rows[0] ?? null;
  }

  const blockedWithHost = async (db: Queryable, userId: string, hostId: string) =>
    (
      await db.query(
        `select 1 from blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)`,
        [userId, hostId],
      )
    ).rows.length > 0;

  /** The plan as `viewerId` may see it: the address, members and chat only for the host and approved people. */
  async function planDto(db: Queryable, viewerId: string, r: PlanRow): Promise<GroupPlanDto> {
    const inside = r.my_status === 'host' || r.my_status === 'approved';
    let members: GroupPlanDto['members'] = [];
    let requests: GroupPlanDto['requests'] = [];
    if (inside) {
      const m = await db.query<{ user_id: string; status: string; display_name: string | null; thumb: string | null }>(
        `select gm.user_id, gm.status, p.display_name,
                (select ph.thumb_key from photos ph where ph.user_id = gm.user_id and ph.moderation_status = 'approved'
                  order by ph.position limit 1) as thumb
           from group_plan_members gm left join profiles p on p.user_id = gm.user_id
          where gm.plan_id = $1 and gm.status in ('host', 'approved')
          order by gm.status = 'host' desc, gm.decided_at`,
        [r.id],
      );
      members = m.rows.map((x) => ({ userId: x.user_id, displayName: x.display_name ?? 'UNDO member', thumbUrl: thumb(x.thumb), host: x.status === 'host' }));
    }
    if (r.my_status === 'host') {
      const q = await db.query<{ user_id: string; display_name: string | null; date_of_birth: string; note: string | null; requested_at: Date; thumb: string | null }>(
        `select gm.user_id, p.display_name, u.date_of_birth, gm.note, gm.requested_at,
                (select ph.thumb_key from photos ph where ph.user_id = gm.user_id and ph.moderation_status = 'approved'
                  order by ph.position limit 1) as thumb
           from group_plan_members gm join users u on u.id = gm.user_id left join profiles p on p.user_id = gm.user_id
          where gm.plan_id = $1 and gm.status = 'requested' and u.status = 'active'
          order by gm.requested_at`,
        [r.id],
      );
      requests = q.rows.map((x) => ({
        userId: x.user_id,
        displayName: x.display_name ?? 'UNDO member',
        thumbUrl: thumb(x.thumb),
        age: ageOn(x.date_of_birth),
        note: x.note,
        requestedAt: x.requested_at.toISOString(),
      }));
    }
    return { ...summary(r), address: inside ? r.address : null, members, requests };
  }

  /** Everyone in the plan (host and approved) gets a refetch signal; so does anyone else named. */
  async function changed(planId: string, ...also: string[]) {
    const { rows } = await pool.query<{ user_id: string }>(
      `select user_id from group_plan_members where plan_id = $1 and status in ('host', 'approved', 'requested')`,
      [planId],
    );
    for (const id of new Set([...rows.map((r) => r.user_id), ...also])) {
      await pubsub.publish(id, { kind: 'event', event: { type: 'group_plan.updated', planId } });
    }
  }

  async function requirePlan(viewerId: string, planId: string): Promise<PlanRow> {
    const r = await loadPlan(pool, viewerId, planId);
    if (!r) throw notFound('Plan not found.');
    // Across a block, a plan you're not in doesn't exist for you.
    if (!r.my_status && (await blockedWithHost(pool, viewerId, r.host_id))) throw notFound('Plan not found.');
    return r;
  }

  app.get('/v1/irl/plans', { preHandler: guards.onboarded }, async (req): Promise<GroupPlansDto> => {
    const auth = authOf(req);
    const me = await viewerPoint(pool, auth.userId);
    const near = await pool.query<PlanRow>(
      `with me as (select $1::uuid as id, $5::text[] as intents)
       ${PLAN_SELECT}, me
        where gp.cancelled_at is null and gp.starts_at > now() and gp.host_id <> $1 and hu.status = 'active'
          and (mine.status is null or mine.status = 'left')
          and ${AUDIENCE_SQL}
          and (
            ($2::float8 is not null and ${KM('gp.lat', 'gp.lng', '$2::float8', '$3::float8')} <= ${GROUP_PLAN_RADIUS_KM})
            or ($2::float8 is null and lower(hp.city) = lower($4) and exists (select 1 from profiles cp where cp.user_id = gp.host_id))
          )
          and not exists (select 1 from blocks b where (b.blocker_id = $1 and b.blocked_id = gp.host_id)
                                                or (b.blocker_id = gp.host_id and b.blocked_id = $1))
        order by gp.starts_at limit 50`,
      [auth.userId, me.lat, me.lng, me.city, me.intents],
    );
    const mine = await pool.query<PlanRow>(
      `${PLAN_SELECT}
        where mine.status in ('host', 'approved', 'requested')
          and gp.starts_at > now() - make_interval(hours => ${CHAT_OPEN_HOURS_AFTER})
        order by gp.starts_at limit 50`,
      [auth.userId, me.lat, me.lng],
    );
    return {
      nearby: near.rows.map(summary),
      mine: mine.rows.map(summary),
      notice: me.lat === null ? `Showing plans hosted by people in ${me.city}. Share your location in your profile to see plans near you.` : null,
    };
  });

  // Host a plan or party. Rate-limited, and a few upcoming at a time.
  app.post('/v1/irl/plans', { preHandler: guards.onboarded }, async (req, reply): Promise<GroupPlanDto> => {
    const auth = authOf(req);
    await limiter.hit('group-plan-day', auth.userId, 3, 86_400);
    await limiter.hit('group-plan-week', auth.userId, 10, 7 * 86_400);
    const input = parse(GroupPlanInput, req.body);
    const startsAt = new Date(input.startsAt);
    if (startsAt.getTime() < Date.now() + 30 * 60_000) throw badRequest('plan_too_soon', 'Pick a time at least 30 minutes from now.', { startsAt: 'Too soon' });
    if (startsAt.getTime() > Date.now() + GROUP_PLAN_MAX_DAYS_AHEAD * 86_400_000) {
      throw badRequest('plan_too_far', `Pick a time in the next ${GROUP_PLAN_MAX_DAYS_AHEAD} days.`, { startsAt: 'Too far ahead' });
    }
    let area = input.area;
    if (!area) {
      const me = await viewerPoint(pool, auth.userId);
      if (me.lat === null || me.lng === null) {
        throw badRequest('location_needed', 'Share your location in your profile, or search for the area.', { area: 'Choose an area' });
      }
      area = { label: me.city || 'Near me', lat: me.lat, lng: me.lng };
    }
    const id = await withTransaction(pool, async (db) => {
      await db.query(`select pg_advisory_xact_lock(hashtext('group-plan-host:' || $1))`, [auth.userId]);
      const upcoming = await db.query<{ n: number }>(
        `select count(*)::int as n from group_plans where host_id = $1 and cancelled_at is null and starts_at > now()`,
        [auth.userId],
      );
      if ((upcoming.rows[0]?.n ?? 0) >= MAX_UPCOMING_HOSTED) {
        throw conflict('too_many_plans', `You’re hosting ${MAX_UPCOMING_HOSTED} plans already. Host another after one of them.`);
      }
      const { rows } = await db.query<{ id: string }>(
        `insert into group_plans (host_id, title, starts_at, area, lat, lng, address, cap, vibe, audience)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
        [auth.userId, input.title, startsAt, area!.label, area!.lat, area!.lng, input.address, input.cap, input.vibe, input.audience],
      );
      await db.query(`insert into group_plan_members (plan_id, user_id, status, decided_at) values ($1, $2, 'host', now())`, [rows[0]!.id, auth.userId]);
      return rows[0]!.id;
    });
    reply.code(201);
    return planDto(pool, auth.userId, (await loadPlan(pool, auth.userId, id))!);
  });

  app.get<{ Params: { id: string } }>('/v1/irl/plans/:id', { preHandler: guards.onboarded }, async (req): Promise<GroupPlanDto> => {
    const auth = authOf(req);
    return planDto(pool, auth.userId, await requirePlan(auth.userId, req.params.id));
  });

  // Ask to join. The host decides; the address shows once you're approved.
  app.post<{ Params: { id: string } }>('/v1/irl/plans/:id/join', { preHandler: guards.onboarded }, async (req): Promise<GroupPlanDto> => {
    const auth = authOf(req);
    await limiter.hit('group-plan-join', auth.userId, 20, 86_400);
    const { note } = parse(JoinPlanInput, req.body);
    const r = await requirePlan(auth.userId, req.params.id);
    if (r.my_status === 'host') throw conflict('own_plan', 'This is your plan.');
    if (r.cancelled_at || r.starts_at.getTime() <= Date.now()) throw conflict('plan_closed', 'This plan isn’t taking requests any more.');
    if (r.my_status === 'requested' || r.my_status === 'approved') return planDto(pool, auth.userId, r);
    if (r.my_status === 'declined' || r.my_status === 'removed') throw conflict('not_this_time', 'The host can’t take you on this plan.');
    if (r.going >= r.cap) throw conflict('plan_full', 'This plan is full.');
    const me = await viewerPoint(pool, auth.userId);
    if (!audienceFits(r.audience, me.intents)) throw forbidden('audience', 'This plan is for people looking for something else.');
    await pool.query(
      `insert into group_plan_members (plan_id, user_id, status, note, requested_at) values ($1, $2, 'requested', $3, now())
       on conflict (plan_id, user_id) do update set status = 'requested', note = excluded.note, requested_at = now(), decided_at = null
       where group_plan_members.status = 'left'`,
      [r.id, auth.userId, note || null],
    );
    await changed(r.id, auth.userId);
    notifyLater(deps, req.log, r.host_id, planNotice(r.id, r.title, `${(await displayNameOf(deps, auth.userId)) ?? 'Someone'} asked to join.`, 'Someone asked to join your plan'));
    return planDto(pool, auth.userId, (await loadPlan(pool, auth.userId, r.id))!);
  });

  // Withdraw a request, or leave.
  app.delete<{ Params: { id: string } }>('/v1/irl/plans/:id/join', { preHandler: guards.onboarded }, async (req): Promise<GroupPlanDto> => {
    const auth = authOf(req);
    const r = await requirePlan(auth.userId, req.params.id);
    if (r.my_status === 'host') throw conflict('own_plan', 'You’re the host. Cancel the plan instead.');
    await pool.query(
      `update group_plan_members set status = 'left', decided_at = now() where plan_id = $1 and user_id = $2 and status in ('requested', 'approved')`,
      [r.id, auth.userId],
    );
    await changed(r.id, auth.userId);
    return planDto(pool, auth.userId, (await loadPlan(pool, auth.userId, r.id))!);
  });

  // The host approves or declines a request.
  app.post<{ Params: { id: string } }>('/v1/irl/plans/:id/decide', { preHandler: guards.onboarded }, async (req): Promise<GroupPlanDto> => {
    const auth = authOf(req);
    const { userId, approve } = parse(DecideJoinInput, req.body);
    const outcome = await withTransaction(pool, async (db) => {
      const { rows } = await db.query<{ host_id: string; cap: number; title: string; cancelled_at: Date | null }>(
        `select host_id, cap, title, cancelled_at from group_plans where id = $1 for update`,
        [isUuid(req.params.id) ? req.params.id : null],
      );
      const p = rows[0];
      if (!p || p.host_id !== auth.userId) throw notFound('Plan not found.');
      if (p.cancelled_at) throw conflict('plan_closed', 'This plan was cancelled.');
      const going = await db.query<{ n: number }>(
        `select count(*)::int as n from group_plan_members where plan_id = $1 and status in ('host', 'approved')`,
        [req.params.id],
      );
      if (approve && (going.rows[0]?.n ?? 0) >= p.cap) throw conflict('plan_full', 'The plan is full. Decline, or remove someone first.');
      const res = await db.query(
        `update group_plan_members set status = $3, decided_at = now()
          where plan_id = $1 and user_id = $2 and status = 'requested'
            and exists (select 1 from users u where u.id = $2 and u.status = 'active')`,
        [req.params.id, userId, approve ? 'approved' : 'declined'],
      );
      if (!res.rowCount) throw notFound('That request isn’t waiting any more.');
      return p;
    });
    await changed(req.params.id, userId);
    notifyLater(
      deps,
      req.log,
      userId,
      approve
        ? planNotice(req.params.id, outcome.title, 'You’re in. The address and group chat are open to you now.', 'Your request to join a plan was answered')
        : planNotice(req.params.id, outcome.title, 'The host couldn’t fit you in this time.', 'Your request to join a plan was answered'),
    );
    return planDto(pool, auth.userId, (await loadPlan(pool, auth.userId, req.params.id))!);
  });

  // The host removes someone who was approved.
  app.post<{ Params: { id: string } }>('/v1/irl/plans/:id/remove', { preHandler: guards.onboarded }, async (req): Promise<GroupPlanDto> => {
    const auth = authOf(req);
    const { userId } = parse(RemoveMemberInput, req.body);
    const r = await requirePlan(auth.userId, req.params.id);
    if (r.my_status !== 'host') throw notFound('Plan not found.');
    const res = await pool.query(
      `update group_plan_members set status = 'removed', decided_at = now() where plan_id = $1 and user_id = $2 and status in ('approved', 'requested')`,
      [r.id, userId],
    );
    if (!res.rowCount) throw notFound('They’re not in this plan.');
    await changed(r.id, userId);
    return planDto(pool, auth.userId, (await loadPlan(pool, auth.userId, r.id))!);
  });

  // The host cancels the plan. Everyone in it, or asking, is told.
  app.delete<{ Params: { id: string } }>('/v1/irl/plans/:id', { preHandler: guards.onboarded }, async (req): Promise<GroupPlanDto> => {
    const auth = authOf(req);
    const r = await requirePlan(auth.userId, req.params.id);
    if (r.my_status !== 'host') throw notFound('Plan not found.');
    if (!r.cancelled_at) {
      await pool.query(`update group_plans set cancelled_at = now() where id = $1`, [r.id]);
      const { rows } = await pool.query<{ user_id: string }>(
        `select user_id from group_plan_members where plan_id = $1 and status in ('approved', 'requested')`,
        [r.id],
      );
      for (const m of rows) notifyLater(deps, req.log, m.user_id, planNotice(r.id, r.title, 'The host cancelled this plan.', 'A plan was cancelled'));
      await changed(r.id);
    }
    return planDto(pool, auth.userId, (await loadPlan(pool, auth.userId, r.id))!);
  });

  // ---- Group chat: the host and approved people ----

  async function requireInside(userId: string, planId: string): Promise<PlanRow> {
    const r = await loadPlan(pool, userId, planId);
    if (!r || (r.my_status !== 'host' && r.my_status !== 'approved')) throw notFound('Chat not found.');
    return r;
  }

  function toMessage(m: { id: string; plan_id: string; sender_id: string | null; sender_name: string | null; body: string; has_link: boolean; created_at: Date }): GroupMessageDto {
    return {
      id: m.id,
      planId: m.plan_id,
      senderId: m.sender_id,
      senderName: m.sender_name ?? 'Former member',
      body: m.body,
      hasLink: m.has_link,
      createdAt: m.created_at.toISOString(),
    };
  }

  app.get<{ Params: { id: string } }>('/v1/irl/plans/:id/messages', { preHandler: guards.onboarded }, async (req): Promise<GroupMessagesPageDto> => {
    const auth = authOf(req);
    await requireInside(auth.userId, req.params.id);
    const { before, limit } = parse(GroupMessagesQuery, req.query);
    const { rows } = await pool.query<{ id: string; plan_id: string; sender_id: string | null; sender_name: string | null; body: string; has_link: boolean; created_at: Date }>(
      `select gm.id::text as id, gm.plan_id, gm.sender_id, p.display_name as sender_name, gm.body, gm.has_link, gm.created_at
         from group_messages gm left join profiles p on p.user_id = gm.sender_id
        where gm.plan_id = $1 and ($2::bigint is null or gm.id < $2::bigint)
          and not exists (select 1 from blocks b where (b.blocker_id = $4 and b.blocked_id = gm.sender_id)
                                                or (b.blocker_id = gm.sender_id and b.blocked_id = $4))
        order by gm.id desc limit $3`,
      [req.params.id, before ?? null, limit + 1, auth.userId],
    );
    const hasMore = rows.length > limit;
    return { messages: rows.slice(0, limit).reverse().map(toMessage), hasMore };
  });

  app.post<{ Params: { id: string } }>('/v1/irl/plans/:id/messages', { preHandler: guards.member }, async (req, reply): Promise<GroupMessageDto> => {
    const auth = authOf(req);
    await limiter.hit('group-message-minute', auth.userId, 30, 60);
    await limiter.hit('group-message-day', auth.userId, 1000, 86_400);
    const { body } = parse(GroupMessageInput, req.body);
    const r = await requireInside(auth.userId, req.params.id);
    if (r.cancelled_at) throw conflict('plan_closed', 'This plan was cancelled, so its chat is closed.');
    if (r.starts_at.getTime() + CHAT_OPEN_HOURS_AFTER * 3_600_000 < Date.now()) throw conflict('chat_closed', 'This plan’s chat has closed.');
    const { rows } = await pool.query<{ id: string; plan_id: string; sender_id: string; body: string; has_link: boolean; created_at: Date }>(
      `insert into group_messages (plan_id, sender_id, body, has_link) values ($1, $2, $3, $4)
       returning id::text as id, plan_id, sender_id, body, has_link, created_at`,
      [r.id, auth.userId, body, containsLink(body)],
    );
    await pool.query(`update group_plan_members set last_read_id = $3 where plan_id = $1 and user_id = $2`, [r.id, auth.userId, rows[0]!.id]);
    const senderName = await displayNameOf(deps, auth.userId);
    const message = toMessage({ ...rows[0]!, sender_name: senderName });
    // Everyone inside, except people across a block from the sender.
    const members = await pool.query<{ user_id: string }>(
      `select gm.user_id from group_plan_members gm
        where gm.plan_id = $1 and gm.status in ('host', 'approved')
          and not exists (select 1 from blocks b where (b.blocker_id = gm.user_id and b.blocked_id = $2)
                                                or (b.blocker_id = $2 and b.blocked_id = gm.user_id))`,
      [r.id, auth.userId],
    );
    for (const m of members.rows) {
      await pubsub.publish(m.user_id, { kind: 'event', event: { type: 'group_message.created', message } });
      if (m.user_id !== auth.userId) notifyLater(deps, req.log, m.user_id, groupMessageNotice(r.id, r.title, senderName, body));
    }
    reply.code(201);
    return message;
  });

  app.post<{ Params: { id: string } }>('/v1/irl/plans/:id/read', { preHandler: guards.member }, async (req, reply) => {
    const auth = authOf(req);
    await requireInside(auth.userId, req.params.id);
    await pool.query(
      `update group_plan_members set last_read_id = greatest(last_read_id, coalesce((select max(id) from group_messages where plan_id = $1), 0))
        where plan_id = $1 and user_id = $2`,
      [req.params.id, auth.userId],
    );
    reply.code(204);
  });
}

export async function exportGroupPlans(db: Queryable, userId: string): Promise<unknown> {
  const hosted = await db.query(
    `select id, title, starts_at, area, address, cap, vibe, audience, cancelled_at, created_at from group_plans where host_id = $1 order by created_at`,
    [userId],
  );
  const joined = await db.query(
    `select plan_id, status, note, requested_at, decided_at from group_plan_members where user_id = $1 and status <> 'host' order by requested_at`,
    [userId],
  );
  const messages = await db.query(`select plan_id, body, created_at from group_messages where sender_id = $1 order by id`, [userId]);
  return { hosted: hosted.rows, joined: joined.rows, messages: messages.rows };
}
