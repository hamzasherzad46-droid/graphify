import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { BlockInput, ReportInput, reportPriority, type BlockedUserDto } from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction } from '../db';
import { HttpError, notFound } from '../errors';
import { emails } from '../mail';
import { isUuid, parse } from '../lib/validate';
import { audit } from '../audit';
import { authOf, type Guards } from '../auth/guards';
import { publishMatchRemoved } from '../matching/routes';
import { blockUser, captureEvidence } from './service';

export function registerSafetyRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, limiter, mailer } = deps;

  async function requireUserExists(userId: string): Promise<void> {
    const { rows } = await pool.query(`select 1 from users where id = $1`, [userId]);
    if (!rows[0]) throw notFound('This account no longer exists.');
  }

  // Blocking and reporting are available to every signed-in account, including suspended ones.
  app.post('/v1/blocks', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    await limiter.hit('block', auth.userId, 200, 86_400);
    const { userId } = parse(BlockInput, req.body);
    if (userId === auth.userId) throw new HttpError(400, 'invalid_target', 'You cannot block yourself.');
    await requireUserExists(userId);
    const removed = await withTransaction(pool, (db) => blockUser(db, auth.userId, userId));
    if (removed) await publishMatchRemoved(deps, removed);
    reply.code(204);
  });

  app.get('/v1/blocks', { preHandler: guards.auth }, async (req): Promise<BlockedUserDto[]> => {
    const auth = authOf(req);
    const { rows } = await pool.query<{ blocked_id: string; display_name: string | null; created_at: Date }>(
      `select b.blocked_id, p.display_name, b.created_at
         from blocks b left join profiles p on p.user_id = b.blocked_id
        where b.blocker_id = $1 order by b.created_at desc`,
      [auth.userId],
    );
    return rows.map((r) => ({ userId: r.blocked_id, displayName: r.display_name, blockedAt: r.created_at.toISOString() }));
  });

  app.delete<{ Params: { userId: string } }>('/v1/blocks/:userId', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    if (!isUuid(req.params.userId)) throw notFound('Block not found.');
    const { rowCount } = await pool.query(`delete from blocks where blocker_id = $1 and blocked_id = $2`, [
      auth.userId,
      req.params.userId,
    ]);
    if (!rowCount) throw notFound('Block not found.');
    await audit(pool, {
      actorKind: 'user',
      actorId: auth.userId,
      action: 'user.unblocked',
      targetKind: 'user',
      targetId: req.params.userId,
    });
    reply.code(204);
  });

  app.post('/v1/reports', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    await limiter.hit('report', auth.userId, 20, 86_400);
    const input = parse(ReportInput, req.body);
    if (input.userId === auth.userId) throw new HttpError(400, 'invalid_target', 'You cannot report yourself.');
    await requireUserExists(input.userId);

    const reportId = randomUUID();
    const priority = reportPriority(input.category);
    const removed = await withTransaction(pool, async (db) => {
      // Evidence is captured first, before blocking removes the conversation.
      const evidence = await captureEvidence(db, deps, reportId, auth.userId, input.userId);
      await db.query(
        `insert into reports (id, reporter_id, reported_user_id, category, priority, context, details, snapshot, evidence)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          reportId,
          auth.userId,
          input.userId,
          input.category,
          priority,
          input.context,
          input.details,
          JSON.stringify(evidence.snapshot),
          JSON.stringify(evidence.messages),
        ],
      );
      await audit(db, {
        actorKind: 'user',
        actorId: auth.userId,
        action: 'report.created',
        targetKind: 'report',
        targetId: reportId,
        metadata: { category: input.category, priority },
      });
      return input.alsoBlock ? blockUser(db, auth.userId, input.userId) : null;
    });
    if (removed) await publishMatchRemoved(deps, removed);

    await mailer.send({ to: auth.email, ...emails.reportReceived() }).catch((err) => req.log.error({ err }, 'mail failed'));
    if (priority === 1) {
      const staff = await pool.query<{ email: string }>(
        `select u.email from staff_members s join users u on u.id = s.user_id where u.status = 'active'`,
      );
      for (const s of staff.rows) {
        await mailer
          .send({ to: s.email, ...emails.urgentReport(reportId, input.category) })
          .catch((err) => req.log.error({ err }, 'mail failed'));
      }
    }
    reply.code(201);
    return { reportId, blocked: input.alsoBlock };
  });
}
