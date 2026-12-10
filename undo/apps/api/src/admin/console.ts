import type { FastifyInstance } from 'fastify';
import {
  AccountActionInput,
  promptQuestion,
  StaffGrantInput,
  StaffRoleInput,
  type AdminUserDetailDto,
  type AdminUserSummaryDto,
  type AuditPageDto,
  type ModerationOverviewDto,
  type StaffMemberDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction } from '../db';
import { HttpError, conflict, forbidden, notFound } from '../errors';
import { isUuid, parse } from '../lib/validate';
import { audit } from '../audit';
import { authOf, type Guards } from '../auth/guards';
import { signMediaUrl } from '../media/signing';
import { promptsJson } from '../profiles/prompts';
import { songLine, songsJson } from '../profiles/soundtrack';
import { applyAccountAction, notifyAccountAction } from './actions';
import { adminPremium } from '../premium/routes';
import { REPORT_SELECT, toSummary, type ReportRow } from './routes';
import { resetStaffTwoStep } from '../staff/two-step';

interface UserRow {
  id: string;
  email: string;
  display_name: string | null;
  status: AdminUserSummaryDto['status'];
  created_at: Date;
  staff_role: AdminUserSummaryDto['staffRole'];
}

const USER_SELECT = `
  select u.id, u.email, p.display_name, u.status, u.created_at, sm.role as staff_role
    from users u
    left join profiles p on p.user_id = u.id
    left join staff_members sm on sm.user_id = u.id`;

function toUserSummary(r: UserRow): AdminUserSummaryDto {
  return {
    userId: r.id,
    email: r.email,
    displayName: r.display_name,
    status: r.status,
    createdAt: r.created_at.toISOString(),
    staffRole: r.staff_role,
  };
}

/** Escapes LIKE wildcards in user input. */
function likeEscape(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function registerConsoleRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config } = deps;
  const sign = (key: string) => signMediaUrl(config.publicApiUrl, config.appSecret, key);

  app.get('/v1/admin/overview', { preHandler: guards.staff }, async (req): Promise<ModerationOverviewDto> => {
    const auth = authOf(req);
    const { rows } = await pool.query<{
      role: 'moderator' | 'admin';
      reports: number;
      reports_oldest: Date | null;
      by_priority: Record<string, number> | null;
      photos: number;
      photos_oldest: Date | null;
      chat: number;
      chat_oldest: Date | null;
    }>(
      `select (select role from staff_members where user_id = $1) as role,
              (select count(*)::int from reports where status = 'open') as reports,
              (select min(created_at) from reports where status = 'open') as reports_oldest,
              (select json_object_agg(priority, n) from (select priority, count(*)::int as n from reports
                 where status = 'open' group by priority) x) as by_priority,
              (select count(*)::int from photos where moderation_status = 'pending') as photos,
              (select min(created_at) from photos where moderation_status = 'pending') as photos_oldest,
              (select count(*)::int from message_images where moderation_status = 'pending') as chat,
              (select min(created_at) from message_images where moderation_status = 'pending') as chat_oldest`,
      [auth.userId],
    );
    const r = rows[0]!;
    return {
      role: r.role,
      reports: { waiting: r.reports, oldestAt: r.reports_oldest?.toISOString() ?? null, byPriority: r.by_priority ?? {} },
      profilePhotos: { waiting: r.photos, oldestAt: r.photos_oldest?.toISOString() ?? null },
      chatPhotos: { waiting: r.chat, oldestAt: r.chat_oldest?.toISOString() ?? null },
    };
  });

  // Find an account by ID, email (or its start) or profile name.
  app.get<{ Querystring: { q?: string } }>(
    '/v1/admin/users',
    { preHandler: guards.staff },
    async (req): Promise<AdminUserSummaryDto[]> => {
      const auth = authOf(req);
      const q = (req.query.q ?? '').trim();
      if (q.length < 2 || q.length > 200) {
        throw new HttpError(400, 'invalid_query', 'Enter at least 2 characters: a name, an email address or an account ID.');
      }
      let rows: UserRow[];
      // (isUuid narrows its argument, so test a copy typed as unknown.)
      if (isUuid(q as unknown)) {
        rows = (await pool.query<UserRow>(`${USER_SELECT} where u.id = $1`, [q])).rows;
      } else {
        // The start of an email address, or any part of a profile name.
        rows = (
          await pool.query<UserRow>(
            `${USER_SELECT} where u.email like $1 escape '\\' or p.display_name ilike $2 escape '\\'
              order by p.display_name nulls last, u.email limit 20`,
            [`${likeEscape(q.toLowerCase())}%`, `%${likeEscape(q)}%`],
          )
        ).rows;
      }
      await audit(pool, { actorKind: 'staff', actorId: auth.userId, action: 'user.searched', metadata: { results: rows.length } });
      return rows.map(toUserSummary);
    },
  );

  // An account's details and history. Message content is not shown here: staff see messages only
  // through the evidence copied into a report.
  app.get<{ Params: { id: string } }>(
    '/v1/admin/users/:id',
    { preHandler: guards.staff },
    async (req): Promise<AdminUserDetailDto> => {
      const auth = authOf(req);
      if (!isUuid(req.params.id)) throw notFound('Account not found.');
      const { rows } = await pool.query<
        UserRow & {
          suspended_until: Date | null;
          email_verified_at: Date | null;
          age_verified_at: Date | null;
          last_active_at: Date | null;
          bio: string | null;
          city: string | null;
          match_count: number;
          reports_made: number;
        }
      >(
        `${USER_SELECT.replace(
          'select u.id,',
          `select u.suspended_until, u.email_verified_at, u.age_verified_at, u.last_active_at, p.bio, p.city,
                  (select count(*)::int from matches m where u.id in (m.user_low, m.user_high)) as match_count,
                  (select count(*)::int from reports r where r.reporter_id = u.id) as reports_made, u.id,`,
        )} where u.id = $1`,
        [req.params.id],
      );
      const u = rows[0];
      if (!u) throw notFound('Account not found.');
      const prompts = await pool.query<{ prompts: Array<{ promptId: string; answer: string }>; songs: Array<{ title: string; artist: string }> }>(
        `select ${promptsJson('$1')} as prompts, ${songsJson('$1')} as songs`,
        [u.id],
      );
      const photos = await pool.query<{ storage_key: string; moderation_status: 'pending' | 'approved' | 'rejected' }>(
        `select storage_key, moderation_status from photos where user_id = $1 order by position`,
        [u.id],
      );
      const reports = await pool.query<ReportRow>(`${REPORT_SELECT} where r.reported_user_id = $1 order by r.created_at desc limit 50`, [
        u.id,
      ]);
      const actions = await pool.query<{ action: string; reason: string; created_at: Date; expires_at: Date | null; staff_name: string | null }>(
        `select a.action, a.reason, a.created_at, a.expires_at, coalesce(p.display_name, su.email) as staff_name
           from moderation_actions a
           left join users su on su.id = a.staff_user_id
           left join profiles p on p.user_id = a.staff_user_id
          where a.target_user_id = $1 and a.action in ('warn', 'suspend', 'ban', 'unban')
          order by a.created_at desc limit 50`,
        [u.id],
      );
      await audit(pool, { actorKind: 'staff', actorId: auth.userId, action: 'user.viewed', targetKind: 'user', targetId: u.id });
      return {
        ...toUserSummary(u),
        suspendedUntil: u.suspended_until?.toISOString() ?? null,
        emailVerified: u.email_verified_at !== null,
        ageVerified: u.age_verified_at !== null,
        lastActiveAt: u.last_active_at?.toISOString() ?? null,
        profile:
          u.display_name !== null
            ? {
                displayName: u.display_name,
                bio: u.bio ?? '',
                prompts: (prompts.rows[0]?.prompts ?? []).map((x) => ({
                  question: promptQuestion(x.promptId) ?? x.promptId,
                  answer: x.answer,
                })),
                songs: (prompts.rows[0]?.songs ?? []).map(songLine),
                city: u.city ?? '',
                photos: photos.rows.map((p) => ({ url: sign(p.storage_key), status: p.moderation_status })),
              }
            : null,
        matchCount: u.match_count,
        reportsAbout: reports.rows.map(toSummary),
        reportsMade: u.reports_made,
        actions: actions.rows.map((a) => ({
          action: a.action,
          reason: a.reason,
          createdAt: a.created_at.toISOString(),
          expiresAt: a.expires_at?.toISOString() ?? null,
          staffName: a.staff_name,
        })),
        premium: await adminPremium(pool, u.id),
      };
    },
  );

  // Warn, suspend or ban without a report (for example after spotting abuse in the queues).
  app.post<{ Params: { id: string } }>(
    '/v1/admin/users/:id/action',
    { preHandler: guards.staff },
    async (req) => {
      const auth = authOf(req);
      if (!isUuid(req.params.id)) throw notFound('Account not found.');
      const input = parse(AccountActionInput, req.body);
      const result = await withTransaction(pool, async (db) => {
        const status = await db.query<{ status: string }>(`select status from users where id = $1`, [req.params.id]);
        if (status.rows[0]?.status === 'banned') throw conflict('already_banned', 'This account is already banned.');
        const r = await applyAccountAction(db, deps, {
          staffId: auth.userId,
          targetId: req.params.id,
          action: input.action,
          reason: input.reason,
          suspendDays: input.suspendDays,
          banNote: `staff ${auth.userId}`,
        });
        await db.query(
          `insert into moderation_actions (staff_user_id, target_user_id, action, reason, expires_at) values ($1, $2, $3, $4, $5)`,
          [auth.userId, req.params.id, input.action, input.reason, r.suspendedUntil],
        );
        await audit(db, {
          actorKind: 'staff',
          actorId: auth.userId,
          action: `user.${input.action}`,
          targetKind: 'user',
          targetId: req.params.id,
          metadata: input.action === 'suspend' ? { suspendDays: input.suspendDays } : {},
        });
        return r;
      });
      await notifyAccountAction(deps, result);
      return { status: input.action === 'ban' ? 'banned' : input.action === 'suspend' ? 'suspended' : 'active' };
    },
  );

  // ---- Admins only ----

  app.get<{ Querystring: { before?: string; limit?: string; q?: string } }>(
    '/v1/admin/audit',
    { preHandler: guards.admin },
    async (req): Promise<AuditPageDto> => {
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
      const before = /^\d{1,18}$/.test(req.query.before ?? '') ? req.query.before! : null;
      const q = (req.query.q ?? '').trim();
      const params: unknown[] = [limit + 1];
      const where: string[] = [];
      if (before) {
        params.push(before);
        where.push(`a.id < $${params.length}`);
      }
      if (q) {
        // An account or report ID matches the actor or the target; anything else matches the action.
        params.push(isUuid(q) ? q : likeEscape(q));
        where.push(
          isUuid(q)
            ? `(a.actor_id::text = $${params.length} or a.target_id = $${params.length})`
            : `a.action like $${params.length} || '%' escape '\\'`,
        );
      }
      const { rows } = await pool.query<{
        id: string;
        actor_kind: 'user' | 'staff' | 'system';
        actor_id: string | null;
        actor_email: string | null;
        action: string;
        target_kind: string | null;
        target_id: string | null;
        metadata: Record<string, unknown>;
        created_at: Date;
      }>(
        `select a.id::text, a.actor_kind, a.actor_id, u.email as actor_email, a.action, a.target_kind, a.target_id,
                a.metadata, a.created_at
           from audit_log a left join users u on u.id = a.actor_id
          ${where.length ? `where ${where.join(' and ')}` : ''}
          order by a.id desc limit $1`,
        params,
      );
      const page = rows.slice(0, limit);
      return {
        entries: page.map((r) => ({
          id: r.id,
          actorKind: r.actor_kind,
          actorId: r.actor_id,
          actorEmail: r.actor_email,
          action: r.action,
          targetKind: r.target_kind,
          targetId: r.target_id,
          metadata: r.metadata,
          createdAt: r.created_at.toISOString(),
        })),
        nextBefore: rows.length > limit ? page[page.length - 1]!.id : null,
      };
    },
  );

  app.get('/v1/admin/staff', { preHandler: guards.admin }, async (): Promise<StaffMemberDto[]> => {
    const { rows } = await pool.query<{
      user_id: string;
      email: string;
      display_name: string | null;
      role: 'moderator' | 'admin';
      set_up: boolean;
      created_at: Date;
    }>(
      `select sm.user_id, u.email, p.display_name, sm.role, coalesce(t.confirmed_at is not null, false) as set_up, sm.created_at
         from staff_members sm join users u on u.id = sm.user_id
         left join profiles p on p.user_id = sm.user_id
         left join staff_two_step t on t.user_id = sm.user_id
        order by sm.role, u.email`,
    );
    return rows.map((r) => ({
      userId: r.user_id,
      email: r.email,
      displayName: r.display_name,
      role: r.role,
      twoStepSetUp: r.set_up,
      since: r.created_at.toISOString(),
    }));
  });

  // Gives an existing, verified account staff access. Staff accounts are never created here.
  app.post('/v1/admin/staff', { preHandler: guards.admin }, async (req, reply) => {
    const auth = authOf(req);
    const input = parse(StaffGrantInput, req.body);
    await withTransaction(pool, async (db) => {
      const { rows } = await db.query<{ id: string; verified: boolean; status: string }>(
        `select id, email_verified_at is not null as verified, status from users where email = $1`,
        [input.email],
      );
      const user = rows[0];
      if (!user) throw notFound('No account uses that email address. They need to sign up first.');
      if (!user.verified) throw conflict('email_not_verified', 'That account has not verified its email address yet.');
      if (user.status !== 'active') throw conflict('account_not_active', 'That account is suspended or banned.');
      const ins = await db.query(`insert into staff_members (user_id, role) values ($1, $2) on conflict do nothing`, [
        user.id,
        input.role,
      ]);
      if (!ins.rowCount) throw conflict('already_staff', 'That account already has staff access.');
      await audit(db, {
        actorKind: 'staff',
        actorId: auth.userId,
        action: 'staff.granted',
        targetKind: 'user',
        targetId: user.id,
        metadata: { role: input.role },
      });
    });
    reply.code(201);
    return { status: 'granted' };
  });

  app.put<{ Params: { id: string } }>('/v1/admin/staff/:id', { preHandler: guards.admin }, async (req) => {
    const auth = authOf(req);
    if (!isUuid(req.params.id)) throw notFound('Staff member not found.');
    if (req.params.id === auth.userId) throw forbidden('own_access', 'Another admin must change your own access.');
    const { role } = parse(StaffRoleInput, req.body);
    const { rowCount } = await pool.query(`update staff_members set role = $2 where user_id = $1`, [req.params.id, role]);
    if (!rowCount) throw notFound('Staff member not found.');
    await audit(pool, { actorKind: 'staff', actorId: auth.userId, action: 'staff.role_changed', targetKind: 'user', targetId: req.params.id, metadata: { role } });
    return { status: 'updated' };
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/staff/:id', { preHandler: guards.admin }, async (req, reply) => {
    const auth = authOf(req);
    if (!isUuid(req.params.id)) throw notFound('Staff member not found.');
    if (req.params.id === auth.userId) throw forbidden('own_access', 'Another admin must change your own access.');
    await withTransaction(pool, async (db) => {
      const { rowCount } = await db.query(`delete from staff_members where user_id = $1`, [req.params.id]);
      if (!rowCount) throw notFound('Staff member not found.');
      await resetStaffTwoStep(db, req.params.id);
      await audit(db, { actorKind: 'staff', actorId: auth.userId, action: 'staff.removed', targetKind: 'user', targetId: req.params.id });
    });
    reply.code(204);
  });

  // For a staff member who lost their authenticator and recovery codes: they set it up again
  // at their next sign-in.
  app.post<{ Params: { id: string } }>('/v1/admin/staff/:id/reset-two-step', { preHandler: guards.admin }, async (req) => {
    const auth = authOf(req);
    if (!isUuid(req.params.id)) throw notFound('Staff member not found.');
    if (req.params.id === auth.userId) throw forbidden('own_access', 'Use a recovery code, or ask another admin.');
    await withTransaction(pool, async (db) => {
      const { rows } = await db.query(`select 1 from staff_members where user_id = $1`, [req.params.id]);
      if (!rows[0]) throw notFound('Staff member not found.');
      await resetStaffTwoStep(db, req.params.id);
      await audit(db, { actorKind: 'staff', actorId: auth.userId, action: 'staff.two_step_reset', targetKind: 'user', targetId: req.params.id });
    });
    return { status: 'reset' };
  });
}
