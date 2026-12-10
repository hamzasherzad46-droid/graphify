import type { FastifyInstance } from 'fastify';
import {
  MAX_PLAN_DAYS_AHEAD,
  MAX_PLAN_IDEAS,
  PlanConfirmInput,
  PlanCreateInput,
  PlanIdeaInput,
  PlanVoteInput,
  type PlanDto,
  type PlanVote,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../errors';
import { containsLink, isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { recipientOf, voiceFirstApplies } from '../messaging/routes';
import { buildIcs, signCalendarUrl, verifyCalendarSignature } from './calendar';
import { notifyLater, planNotice, type PlanChange } from '../push/notify';

/** A confirmed plan counts as current until six hours after it starts. */
const PAST_AFTER_MS = 6 * 3600 * 1000;
/** Calendar entries last two hours (people can change it in their calendar). */
const EVENT_MS = 2 * 3600 * 1000;

interface PlanRow {
  id: string;
  match_id: string;
  conversation_id: string;
  creator_id: string | null;
  title: string;
  status: 'planning' | 'confirmed' | 'cancelled';
  chosen_option_id: string | null;
  created_at: Date;
  updated_at: Date;
  user_low: string;
  user_high: string;
  low_name: string | null;
  high_name: string | null;
  low_status: string;
  high_status: string;
  ideas: Array<{
    id: string;
    title: string;
    place: string | null;
    starts_at: string;
    proposed_by: string | null;
    votes: Record<string, number>;
  }>;
}

const PLAN_SELECT = `
  select o.id, o.match_id, c.id as conversation_id, o.creator_id, o.title, o.status, o.chosen_option_id,
         o.created_at, o.updated_at, mt.user_low, mt.user_high,
         (select display_name from profiles where user_id = mt.user_low) as low_name,
         (select display_name from profiles where user_id = mt.user_high) as high_name,
         (select status from users where id = mt.user_low) as low_status,
         (select status from users where id = mt.user_high) as high_status,
         coalesce((select json_agg(json_build_object(
                     'id', op.id, 'title', op.title, 'place', op.place, 'starts_at', op.starts_at, 'proposed_by', op.proposed_by,
                     'votes', coalesce((select json_object_agg(v.user_id, v.value) from outing_votes v where v.option_id = op.id), '{}'::json))
                   order by op.starts_at, op.created_at)
                     from outing_options op where op.outing_id = o.id), '[]'::json) as ideas
    from outings o
    join matches mt on mt.id = o.match_id
    join conversations c on c.match_id = mt.id`;

/** Planning, or confirmed and not yet past. Expects the plan as `o`. */
const CURRENT = `(o.status = 'planning' or (o.status = 'confirmed' and
  (select op.starts_at from outing_options op where op.id = o.chosen_option_id) > now() - interval '6 hours'))`;

const vote = (v: number | undefined): PlanVote | null => (v === 1 ? 'yes' : v === -1 ? 'no' : null);

function toDto(r: PlanRow, viewerId: string, deps: Pick<AppDeps, 'config'>, now = Date.now()): PlanDto {
  const otherId = r.user_low === viewerId ? r.user_high : r.user_low;
  const chosen = r.ideas.find((i) => i.id === r.chosen_option_id);
  const past = r.status === 'confirmed' && !!chosen && new Date(chosen.starts_at).getTime() < now - PAST_AFTER_MS;
  return {
    id: r.id,
    matchId: r.match_id,
    conversationId: r.conversation_id,
    title: r.title,
    status: past ? 'past' : r.status,
    startedByMe: r.creator_id === viewerId,
    other: { userId: otherId, displayName: r.user_low === viewerId ? r.high_name : r.low_name },
    ideas: r.ideas.map((i) => ({
      id: i.id,
      title: i.title,
      place: i.place,
      startsAt: new Date(i.starts_at).toISOString(),
      proposedByMe: i.proposed_by === viewerId,
      myVote: vote(i.votes[viewerId]),
      theirVote: vote(i.votes[otherId]),
    })),
    chosenIdeaId: r.chosen_option_id,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    calendarUrl:
      r.status === 'confirmed' ? signCalendarUrl(deps.config.publicApiUrl, deps.config.appSecret, r.id, viewerId, now) : null,
  };
}

async function loadPlan(db: Queryable, planId: string): Promise<PlanRow | null> {
  if (!isUuid(planId)) return null;
  const { rows } = await db.query<PlanRow>(`${PLAN_SELECT} where o.id = $1`, [planId]);
  return rows[0] ?? null;
}

const isMember = (r: PlanRow, userId: string) => r.user_low === userId || r.user_high === userId;

export function registerPlannerRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, limiter, pubsub } = deps;

  /** The plan, if the caller is one of the two people in it. */
  async function requirePlan(db: Queryable, planId: string, userId: string): Promise<PlanRow> {
    const r = await loadPlan(db, planId);
    if (!r || !isMember(r, userId)) throw notFound('Plan not found.');
    return r;
  }

  /** Tells the other person about a change on their devices (if they want plan notifications). */
  function notifyOther(
    r: PlanRow,
    actorId: string,
    change: PlanChange,
    log: { error: (obj: unknown, msg: string) => void },
    ideaTitle?: string,
  ): void {
    const otherId = r.user_low === actorId ? r.user_high : r.user_low;
    const actorName = r.user_low === actorId ? r.low_name : r.high_name;
    notifyLater(deps, log, otherId, planNotice(r.id, change, actorName, r.title, ideaTitle));
  }

  /** Both people get their own view of the plan as it is now. */
  async function publish(planId: string): Promise<PlanRow> {
    const r = (await loadPlan(pool, planId))!;
    for (const userId of [r.user_low, r.user_high]) {
      await pubsub.publish(userId, { kind: 'event', event: { type: 'plan.updated', plan: toDto(r, userId, deps) } });
    }
    return r;
  }

  /** The other person has to be able to see the change (not suspended or closing their account). */
  function requireOtherActive(r: PlanRow, userId: string): void {
    const status = r.user_low === userId ? r.high_status : r.low_status;
    if (status !== 'active') throw forbidden('recipient_unavailable', 'This person can’t make plans right now.');
  }

  /** Locks the plan for a change and checks it is still being planned. */
  async function lockOpen(db: Queryable, planId: string, userId: string): Promise<void> {
    const r = await requirePlan(db, planId, userId);
    requireOtherActive(r, userId);
    const { rows } = await db.query<{ status: string }>(`select status from outings where id = $1 for update`, [r.id]);
    if (rows[0]?.status !== 'planning') {
      throw conflict('plan_not_open', 'This plan isn’t open for changes. Use “Change plans” to reopen it.');
    }
  }

  app.get<{ Params: { id: string } }>('/v1/conversations/:id/plan', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    if (!isUuid(req.params.id)) throw notFound('Conversation not found.');
    const member = await pool.query(
      `select 1 from conversations c join matches mt on mt.id = c.match_id where c.id = $1 and $2 in (mt.user_low, mt.user_high)`,
      [req.params.id, auth.userId],
    );
    if (!member.rows[0]) throw notFound('Conversation not found.');
    const { rows } = await pool.query<PlanRow>(
      `${PLAN_SELECT}
        where c.id = $1 and ${CURRENT}
        order by o.created_at desc limit 1`,
      [req.params.id],
    );
    return { plan: rows[0] ? toDto(rows[0], auth.userId, deps) : null };
  });

  app.post<{ Params: { id: string } }>('/v1/conversations/:id/plans', { preHandler: guards.member }, async (req, reply) => {
    const auth = authOf(req);
    await limiter.hit('plan-day', auth.userId, 20, 86_400);
    const { title } = parse(PlanCreateInput, req.body);
    if (containsLink(title)) throw badRequest('invalid_input', 'Links can’t be added to plans.', { title: 'Links can’t be added to plans' });
    if (!isUuid(req.params.id)) throw notFound('Conversation not found.');
    const planId = await withTransaction(pool, async (db) => {
      const m = await db.query<{ match_id: string; other_id: string; other_status: string }>(
        `select mt.id as match_id, u.id as other_id, u.status as other_status
           from conversations c
           join matches mt on mt.id = c.match_id
           join users u on u.id = case when mt.user_low = $2 then mt.user_high else mt.user_low end
          where c.id = $1 and $2 in (mt.user_low, mt.user_high)
            for update of mt`,
        [req.params.id, auth.userId],
      );
      const match = m.rows[0];
      if (!match) throw notFound('Conversation not found.');
      if (match.other_status !== 'active') throw forbidden('recipient_unavailable', 'This person can’t make plans right now.');
      const other = await recipientOf(db, match.other_id, req.params.id);
      if (other && voiceFirstApplies(other)) {
        throw conflict('voice_first', 'They use Voice First: say hi with a voice note first. Plans unlock when they reply.');
      }
      const current = await db.query(`select 1 from outings o where o.match_id = $1 and ${CURRENT}`, [match.match_id]);
      if (current.rows[0]) throw conflict('plan_exists', 'You already have a plan going. Change or cancel it first.');
      const ins = await db.query<{ id: string }>(
        `insert into outings (match_id, creator_id, title) values ($1, $2, $3) returning id`,
        [match.match_id, auth.userId, title],
      );
      return ins.rows[0]!.id;
    });
    const r = await publish(planId);
    notifyOther(r, auth.userId, 'started', req.log);
    reply.code(201);
    return toDto(r, auth.userId, deps);
  });

  app.get('/v1/plans', { preHandler: guards.member }, async (req): Promise<PlanDto[]> => {
    const auth = authOf(req);
    const { rows } = await pool.query<PlanRow & { current: boolean }>(
      `${PLAN_SELECT.replace('select o.id,', `select ${CURRENT} as current, o.id,`)}
        where $1 in (mt.user_low, mt.user_high)
          and (${CURRENT} or o.updated_at > now() - interval '60 days')
        order by 1 desc, o.updated_at desc
        limit 100`,
      [auth.userId],
    );
    return rows.map((r) => toDto(r, auth.userId, deps));
  });

  app.get<{ Params: { id: string } }>('/v1/plans/:id', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    return toDto(await requirePlan(pool, req.params.id, auth.userId), auth.userId, deps);
  });

  app.post<{ Params: { id: string } }>('/v1/plans/:id/ideas', { preHandler: guards.member }, async (req, reply) => {
    const auth = authOf(req);
    await limiter.hit('plan-idea-day', auth.userId, 60, 86_400);
    const input = parse(PlanIdeaInput, req.body);
    const fields: Record<string, string> = {};
    if (containsLink(input.title)) fields.title = 'Links can’t be added to plans';
    if (input.place && containsLink(input.place)) fields.place = 'Links can’t be added to plans';
    const startsAt = new Date(input.startsAt);
    if (startsAt.getTime() <= Date.now()) fields.startsAt = 'Choose a time that hasn’t passed';
    else if (startsAt.getTime() > Date.now() + MAX_PLAN_DAYS_AHEAD * 86_400_000) fields.startsAt = 'Choose a time in the next six months';
    if (Object.keys(fields).length) throw badRequest('invalid_input', Object.values(fields)[0]!, fields);

    await withTransaction(pool, async (db) => {
      await lockOpen(db, req.params.id, auth.userId);
      // Ideas whose time has passed don't count, so an old plan can always be revived.
      const count = await db.query<{ n: number }>(
        `select count(*)::int as n from outing_options where outing_id = $1 and starts_at > now()`,
        [req.params.id],
      );
      if (count.rows[0]!.n >= MAX_PLAN_IDEAS) {
        throw conflict('too_many_ideas', `A plan can hold ${MAX_PLAN_IDEAS} ideas. Remove one to add another.`);
      }
      const ins = await db.query<{ id: string }>(
        `insert into outing_options (outing_id, title, place, starts_at, proposed_by) values ($1, $2, $3, $4, $5) returning id`,
        [req.params.id, input.title, input.place ?? null, startsAt, auth.userId],
      );
      // Suggesting something counts as a yes from you.
      await db.query(`insert into outing_votes (option_id, user_id, value) values ($1, $2, 1)`, [ins.rows[0]!.id, auth.userId]);
      await db.query(`update outings set updated_at = now() where id = $1`, [req.params.id]);
    });
    const r = await publish(req.params.id);
    notifyOther(r, auth.userId, 'idea', req.log, input.title);
    reply.code(201);
    return toDto(r, auth.userId, deps);
  });

  app.delete<{ Params: { id: string; ideaId: string } }>(
    '/v1/plans/:id/ideas/:ideaId',
    { preHandler: guards.member },
    async (req) => {
      const auth = authOf(req);
      if (!isUuid(req.params.ideaId)) throw notFound('Idea not found.');
      await withTransaction(pool, async (db) => {
        await lockOpen(db, req.params.id, auth.userId);
        const del = await db.query(
          `delete from outing_options where id = $1 and outing_id = $2 and proposed_by = $3`,
          [req.params.ideaId, req.params.id, auth.userId],
        );
        if (!del.rowCount) throw notFound('Only the person who suggested an idea can remove it.');
        await db.query(`update outings set updated_at = now() where id = $1`, [req.params.id]);
      });
      return toDto(await publish(req.params.id), auth.userId, deps);
    },
  );

  app.put<{ Params: { id: string; ideaId: string } }>(
    '/v1/plans/:id/ideas/:ideaId/vote',
    { preHandler: guards.member },
    async (req) => {
      const auth = authOf(req);
      const { vote: v } = parse(PlanVoteInput, req.body);
      if (!isUuid(req.params.ideaId)) throw notFound('Idea not found.');
      await withTransaction(pool, async (db) => {
        await lockOpen(db, req.params.id, auth.userId);
        const idea = await db.query(`select 1 from outing_options where id = $1 and outing_id = $2`, [req.params.ideaId, req.params.id]);
        if (!idea.rows[0]) throw notFound('Idea not found.');
        if (v === null) {
          await db.query(`delete from outing_votes where option_id = $1 and user_id = $2`, [req.params.ideaId, auth.userId]);
        } else {
          await db.query(
            `insert into outing_votes (option_id, user_id, value) values ($1, $2, $3)
             on conflict (option_id, user_id) do update set value = excluded.value, updated_at = now()`,
            [req.params.ideaId, auth.userId, v === 'yes' ? 1 : -1],
          );
        }
        await db.query(`update outings set updated_at = now() where id = $1`, [req.params.id]);
      });
      return toDto(await publish(req.params.id), auth.userId, deps);
    },
  );

  app.post<{ Params: { id: string } }>('/v1/plans/:id/confirm', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    const { ideaId } = parse(PlanConfirmInput, req.body);
    await withTransaction(pool, async (db) => {
      await lockOpen(db, req.params.id, auth.userId);
      const { rows } = await db.query<{ starts_at: Date; yes: number }>(
        `select op.starts_at, (select count(*)::int from outing_votes v where v.option_id = op.id and v.value = 1) as yes
           from outing_options op where op.id = $1 and op.outing_id = $2`,
        [ideaId, req.params.id],
      );
      const idea = rows[0];
      if (!idea) throw notFound('Idea not found.');
      if (idea.yes < 2) throw conflict('needs_both_yes', 'You both need to say yes to this idea first.');
      if (idea.starts_at.getTime() <= Date.now()) throw conflict('idea_past', 'That time has passed. Suggest a new one.');
      await db.query(
        `update outings set status = 'confirmed', chosen_option_id = $2, confirmed_at = now(), updated_at = now(),
                reminder_sent_at = null
          where id = $1`,
        [req.params.id, ideaId],
      );
    });
    const r = await publish(req.params.id);
    notifyOther(r, auth.userId, 'confirmed', req.log, r.ideas.find((i) => i.id === ideaId)?.title);
    return toDto(r, auth.userId, deps);
  });

  // Back to planning: the ideas and votes stay, nothing is chosen.
  app.post<{ Params: { id: string } }>('/v1/plans/:id/reopen', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    const r = await requirePlan(pool, req.params.id, auth.userId);
    requireOtherActive(r, auth.userId);
    const { rowCount } = await pool.query(
      `update outings o set status = 'planning', chosen_option_id = null, confirmed_at = null, updated_at = now(),
              reminder_sent_at = null
        where o.id = $1 and o.status = 'confirmed' and ${CURRENT}`,
      [r.id],
    );
    if (!rowCount) throw conflict('plan_not_confirmed', 'Only a confirmed plan that hasn’t happened yet can be changed.');
    const updated = await publish(r.id);
    notifyOther(updated, auth.userId, 'reopened', req.log);
    return toDto(updated, auth.userId, deps);
  });

  app.post<{ Params: { id: string } }>('/v1/plans/:id/cancel', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    const r = await requirePlan(pool, req.params.id, auth.userId);
    const { rowCount } = await pool.query(
      `update outings o set status = 'cancelled', cancelled_at = now(), updated_at = now() where o.id = $1 and ${CURRENT}`,
      [r.id],
    );
    if (!rowCount) throw conflict('plan_not_current', 'This plan has already ended.');
    const updated = await publish(r.id);
    notifyOther(updated, auth.userId, 'cancelled', req.log);
    return toDto(updated, auth.userId, deps);
  });

  // The calendar file for a confirmed plan. Opened from a signed link, without the app's sign-in.
  app.get<{ Params: { id: string }; Querystring: { user?: string; exp?: string; sig?: string } }>(
    '/v1/plans/:id/calendar.ics',
    async (req, reply) => {
      const { user, exp, sig } = req.query;
      if (!isUuid(req.params.id) || !isUuid(user)) throw notFound();
      if (!verifyCalendarSignature(deps.config.appSecret, req.params.id, user, exp, sig)) {
        throw new HttpError(403, 'invalid_signature', 'This link has expired. Open the plan in UNDO for a new one.');
      }
      const r = await loadPlan(pool, req.params.id);
      if (!r || !isMember(r, user)) throw notFound();
      const chosen = r.ideas.find((i) => i.id === r.chosen_option_id);
      if (r.status !== 'confirmed' || !chosen) throw conflict('plan_not_confirmed', 'This plan isn’t confirmed.');
      const other = r.user_low === user ? r.high_name : r.low_name;
      const start = new Date(chosen.starts_at);
      const ics = buildIcs({
        uid: `${r.id}@undo-plans`,
        start,
        end: new Date(start.getTime() + EVENT_MS),
        summary: `${chosen.title}${other ? ` with ${other}` : ''}`,
        location: chosen.place,
        description:
          `Planned on UNDO: ${r.title}. ` +
          'Meet somewhere public, tell a friend where you’re going, and plan your own way home. ' +
          'You can change or cancel the plan in UNDO.',
      });
      return reply
        .header('content-type', 'text/calendar; charset=utf-8')
        .header('content-disposition', 'attachment; filename="undo-plan.ics"')
        .header('cache-control', 'private, no-store')
        .send(ics);
    },
  );
}
