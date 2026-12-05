import type { FastifyInstance } from 'fastify';
import {
  PhotoDecisionInput,
  ResolveReportInput,
  UserActionInput,
  type PendingChatPhotoDto,
  type ReportCategory,
  type ReportDetailDto,
  type ReportSummaryDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction } from '../db';
import { HttpError, conflict, forbidden, notFound } from '../errors';
import { emails } from '../mail';
import { isUuid, parse } from '../lib/validate';
import { audit } from '../audit';
import { authOf, type Guards } from '../auth/guards';
import { revokeAllSessions } from '../auth/sessions';
import { emailIdentifierHash } from '../auth/routes';
import { signMediaUrl } from '../media/signing';
import { publishMatchRemoved, removeMatchBetween, type MatchRecord } from '../matching/routes';
import { loadMessage, publishMessage } from '../messaging/routes';
import type { EvidenceMessage, EvidenceSnapshot } from '../safety/service';

interface ReportRow {
  id: string;
  category: ReportCategory;
  priority: number;
  status: ReportSummaryDto['status'];
  context: ReportSummaryDto['context'];
  details: string;
  created_at: Date;
  reporter_id: string | null;
  reported_user_id: string | null;
  display_name: string | null;
  email: string | null;
  user_status: string | null;
}

const REPORT_SELECT = `
  select r.id, r.category, r.priority, r.status, r.context, r.details, r.created_at, r.reporter_id,
         r.reported_user_id, p.display_name, u.email, u.status as user_status
    from reports r
    left join users u on u.id = r.reported_user_id
    left join profiles p on p.user_id = r.reported_user_id`;

function toSummary(r: ReportRow): ReportSummaryDto {
  return {
    id: r.id,
    category: r.category,
    priority: r.priority,
    status: r.status,
    context: r.context,
    details: r.details,
    createdAt: r.created_at.toISOString(),
    reporterId: r.reporter_id,
    reportedUserId: r.reported_user_id,
    reportedUser: { displayName: r.display_name, email: r.email, status: r.user_status },
  };
}

export function registerAdminRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, mailer, pubsub } = deps;
  const sign = (key: string) => signMediaUrl(config.publicApiUrl, config.appSecret, key);
  const sendMail = async (to: string | null | undefined, m: { subject: string; text: string }) => {
    if (to) await mailer.send({ to, ...m }).catch(() => undefined);
  };

  app.get<{ Querystring: { status?: string } }>(
    '/v1/admin/reports',
    { preHandler: guards.staff },
    async (req): Promise<ReportSummaryDto[]> => {
      const status = ['open', 'actioned', 'dismissed'].includes(req.query.status ?? '') ? req.query.status : 'open';
      const { rows } = await pool.query<ReportRow>(
        `${REPORT_SELECT} where r.status = $1 order by r.priority, r.created_at limit 200`,
        [status],
      );
      return rows.map(toSummary);
    },
  );

  app.get<{ Params: { id: string } }>(
    '/v1/admin/reports/:id',
    { preHandler: guards.staff },
    async (req): Promise<ReportDetailDto> => {
      const auth = authOf(req);
      if (!isUuid(req.params.id)) throw notFound('Report not found.');
      const { rows } = await pool.query<
        ReportRow & {
          snapshot: EvidenceSnapshot;
          evidence: EvidenceMessage[];
          resolution_action: string | null;
          resolution_note: string | null;
          resolved_at: Date | null;
        }
      >(
        `${REPORT_SELECT.replace('select r.id,', 'select r.snapshot, r.evidence, r.resolution_action, r.resolution_note, r.resolved_at, r.id,')}
          where r.id = $1`,
        [req.params.id],
      );
      const r = rows[0];
      if (!r) throw notFound('Report not found.');
      const prior = r.reported_user_id
        ? await pool.query<{ action: string; reason: string; created_at: Date }>(
            `select action, reason, created_at from moderation_actions
              where target_user_id = $1 order by created_at desc limit 50`,
            [r.reported_user_id],
          )
        : { rows: [] };
      // Viewing evidence is itself audited.
      await audit(pool, { actorKind: 'staff', actorId: auth.userId, action: 'report.viewed', targetKind: 'report', targetId: r.id });
      return {
        ...toSummary(r),
        snapshot: {
          displayName: r.snapshot.displayName,
          bio: r.snapshot.bio,
          city: r.snapshot.city,
          photos: r.snapshot.photoKeys.map((k) => ({ url: sign(k) })),
        },
        messages: r.evidence.map((m) => ({
          id: m.id,
          fromReporter: m.senderId !== null && m.senderId === r.reporter_id,
          body: m.body,
          createdAt: m.createdAt,
          imageUrl: m.imageKey ? sign(m.imageKey) : null,
        })),
        priorActions: prior.rows.map((a) => ({ action: a.action, reason: a.reason, createdAt: a.created_at.toISOString() })),
        resolution:
          r.resolution_action && r.resolved_at
            ? { action: r.resolution_action, note: r.resolution_note ?? '', resolvedAt: r.resolved_at.toISOString() }
            : null,
      };
    },
  );

  app.post<{ Params: { id: string } }>(
    '/v1/admin/reports/:id/resolve',
    { preHandler: guards.staff },
    async (req) => {
      const auth = authOf(req);
      if (!isUuid(req.params.id)) throw notFound('Report not found.');
      const input = parse(ResolveReportInput, req.body);

      const outcome = await withTransaction(pool, async (db) => {
        const { rows } = await db.query<{
          status: string;
          reporter_id: string | null;
          reported_user_id: string | null;
          reporter_email: string | null;
          reported_email: string | null;
        }>(
          `select r.status, r.reporter_id, r.reported_user_id, ru.email as reporter_email, tu.email as reported_email
             from reports r
             left join users ru on ru.id = r.reporter_id
             left join users tu on tu.id = r.reported_user_id
            where r.id = $1 for update of r`,
          [req.params.id],
        );
        const report = rows[0];
        if (!report) throw notFound('Report not found.');
        if (report.status !== 'open') throw conflict('report_closed', 'This report has already been resolved.');
        if (report.reported_user_id === auth.userId) {
          throw forbidden('conflict_of_interest', 'Another moderator must review reports about you.');
        }
        const target = report.reported_user_id;
        if (input.action !== 'dismiss' && !target) {
          throw new HttpError(409, 'account_deleted', 'The reported account has been deleted; dismiss the report.');
        }

        const removedMatches: MatchRecord[] = [];
        let suspendedUntil: Date | null = null;
        if (input.action === 'suspend' && target) {
          const r = await db.query<{ until: Date }>(
            `update users set status = 'suspended', suspended_until = now() + make_interval(days => $2), updated_at = now()
              where id = $1 and status <> 'banned' returning suspended_until as until`,
            [target, input.suspendDays],
          );
          suspendedUntil = r.rows[0]?.until ?? null;
        }
        if (input.action === 'ban' && target) {
          await db.query(`update users set status = 'banned', suspended_until = null, updated_at = now() where id = $1`, [
            target,
          ]);
          if (report.reported_email) {
            await db.query(
              `insert into banned_identifiers (kind, value_hash, reason) values ('email', $1, $2) on conflict do nothing`,
              [emailIdentifierHash(config.appSecret, report.reported_email), `report ${req.params.id}`],
            );
          }
          await revokeAllSessions(db, target);
          const others = await db.query<{ other: string }>(
            `select case when user_low = $1 then user_high else user_low end as other
               from matches where $1 in (user_low, user_high)`,
            [target],
          );
          for (const o of others.rows) {
            const removed = await removeMatchBetween(db, target, o.other);
            if (removed) removedMatches.push(removed);
          }
        }

        await db.query(
          `update reports set status = $2, resolved_at = now(), resolved_by = $3, resolution_action = $4,
                  resolution_note = $5
            where id = $1`,
          [req.params.id, input.action === 'dismiss' ? 'dismissed' : 'actioned', auth.userId, input.action, input.reason],
        );
        await db.query(
          `insert into moderation_actions (staff_user_id, target_user_id, report_id, action, reason, expires_at)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            auth.userId,
            target,
            req.params.id,
            input.action === 'dismiss' ? 'dismiss_report' : input.action,
            input.reason,
            suspendedUntil,
          ],
        );
        await audit(db, {
          actorKind: 'staff',
          actorId: auth.userId,
          action: `report.${input.action}`,
          targetKind: 'report',
          targetId: req.params.id,
          metadata: { targetUserId: target, suspendDays: input.suspendDays ?? null },
        });
        return { report, removedMatches, suspendedUntil };
      });

      const { report, removedMatches, suspendedUntil } = outcome;
      if (input.action === 'ban' && report.reported_user_id) {
        await pubsub.publish(report.reported_user_id, { kind: 'revoke', sessionId: null });
        for (const m of removedMatches) await publishMatchRemoved(deps, m);
        await sendMail(report.reported_email, emails.banned(input.reason));
      } else if (input.action === 'suspend' && suspendedUntil) {
        await sendMail(report.reported_email, emails.suspended(input.reason, suspendedUntil));
      } else if (input.action === 'warn') {
        await sendMail(report.reported_email, emails.warning(input.reason));
      }
      await sendMail(report.reporter_email, emails.reportReviewed(input.action !== 'dismiss'));
      return { status: input.action === 'dismiss' ? 'dismissed' : 'actioned' };
    },
  );

  app.get('/v1/admin/photos', { preHandler: guards.staff }, async () => {
    const { rows } = await pool.query<{
      id: string;
      user_id: string;
      display_name: string | null;
      storage_key: string;
      created_at: Date;
    }>(
      `select ph.id, ph.user_id, p.display_name, ph.storage_key, ph.created_at
         from photos ph left join profiles p on p.user_id = ph.user_id
        where ph.moderation_status = 'pending'
        order by ph.created_at limit 100`,
    );
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      displayName: r.display_name,
      url: sign(r.storage_key),
      uploadedAt: r.created_at.toISOString(),
    }));
  });

  app.post<{ Params: { id: string } }>(
    '/v1/admin/photos/:id/decision',
    { preHandler: guards.staff },
    async (req) => {
      const auth = authOf(req);
      if (!isUuid(req.params.id)) throw notFound('Photo not found.');
      const input = parse(PhotoDecisionInput, req.body);
      return withTransaction(pool, async (db) => {
        const { rows } = await db.query<{ user_id: string }>(
          `update photos set moderation_status = $2, rejection_reason = $3, reviewed_at = now()
            where id = $1 and moderation_status = 'pending' returning user_id`,
          [req.params.id, input.decision === 'approve' ? 'approved' : 'rejected', input.decision === 'reject' ? input.reason : null],
        );
        const photo = rows[0];
        if (!photo) throw notFound('No pending photo with that ID.');
        await db.query(
          `insert into moderation_actions (staff_user_id, target_user_id, photo_id, action, reason)
           values ($1, $2, $3, $4, $5)`,
          [
            auth.userId,
            photo.user_id,
            req.params.id,
            input.decision === 'approve' ? 'approve_photo' : 'reject_photo',
            input.reason ?? 'approved',
          ],
        );
        await audit(db, {
          actorKind: 'staff',
          actorId: auth.userId,
          action: `photo.${input.decision}`,
          targetKind: 'photo',
          targetId: req.params.id,
        });
        return { status: input.decision === 'approve' ? 'approved' : 'rejected' };
      });
    },
  );

  // Photos sent in chat wait here until a moderator approves them; until then only the sender
  // can open them.
  app.get('/v1/admin/chat-photos', { preHandler: guards.staff }, async (): Promise<PendingChatPhotoDto[]> => {
    const { rows } = await pool.query<{
      message_id: string;
      conversation_id: string;
      sender_id: string | null;
      display_name: string | null;
      storage_key: string;
      created_at: Date;
    }>(
      `select mi.message_id::text as message_id, mi.conversation_id, mi.sender_id, p.display_name, mi.storage_key, mi.created_at
         from message_images mi left join profiles p on p.user_id = mi.sender_id
        where mi.moderation_status = 'pending'
        order by mi.created_at limit 100`,
    );
    return rows.map((r) => ({
      messageId: r.message_id,
      conversationId: r.conversation_id,
      senderId: r.sender_id,
      senderName: r.display_name,
      url: sign(r.storage_key),
      sentAt: r.created_at.toISOString(),
    }));
  });

  app.post<{ Params: { messageId: string } }>(
    '/v1/admin/chat-photos/:messageId/decision',
    { preHandler: guards.staff },
    async (req) => {
      const auth = authOf(req);
      if (!/^[1-9][0-9]{0,17}$/.test(req.params.messageId)) throw notFound('Photo not found.');
      const input = parse(PhotoDecisionInput, req.body);
      const status = input.decision === 'approve' ? 'approved' : 'rejected';
      const decided = await withTransaction(pool, async (db) => {
        const { rows } = await db.query<{ sender_id: string | null; conversation_id: string }>(
          `update message_images set moderation_status = $2, rejection_reason = $3, reviewed_at = now()
            where message_id = $1 and moderation_status = 'pending' returning sender_id, conversation_id`,
          [req.params.messageId, status, input.decision === 'reject' ? input.reason : null],
        );
        const photo = rows[0];
        if (!photo) throw notFound('No pending chat photo with that ID.');
        await db.query(
          `insert into moderation_actions (staff_user_id, target_user_id, message_id, action, reason)
           values ($1, $2, $3, $4, $5)`,
          [
            auth.userId,
            photo.sender_id,
            req.params.messageId,
            input.decision === 'approve' ? 'approve_chat_photo' : 'reject_chat_photo',
            input.reason ?? 'approved',
          ],
        );
        await audit(db, {
          actorKind: 'staff',
          actorId: auth.userId,
          action: `chat_photo.${input.decision}`,
          targetKind: 'message',
          targetId: req.params.messageId,
        });
        return photo;
      });
      // Tell both people: the recipient can now open it, or the sender learns it was not delivered.
      const members = await pool.query<{ user_id: string }>(
        `select user_id from conversation_members where conversation_id = $1`,
        [decided.conversation_id],
      );
      const row = await loadMessage(pool, req.params.messageId);
      if (row) await publishMessage(deps, 'message.updated', row, members.rows.map((m) => m.user_id));
      return { status };
    },
  );

  app.post<{ Params: { id: string } }>(
    '/v1/admin/users/:id/unban',
    { preHandler: guards.staff },
    async (req) => {
      const auth = authOf(req);
      if (!isUuid(req.params.id)) throw notFound('Account not found.');
      const { reason } = parse(UserActionInput, req.body);
      return withTransaction(pool, async (db) => {
        const { rows } = await db.query<{ email: string }>(
          `update users set status = 'active', suspended_until = null, updated_at = now()
            where id = $1 and status in ('banned', 'suspended') returning email`,
          [req.params.id],
        );
        const user = rows[0];
        if (!user) throw notFound('No banned or suspended account with that ID.');
        await db.query(`delete from banned_identifiers where kind = 'email' and value_hash = $1`, [
          emailIdentifierHash(config.appSecret, user.email),
        ]);
        await db.query(
          `insert into moderation_actions (staff_user_id, target_user_id, action, reason) values ($1, $2, 'unban', $3)`,
          [auth.userId, req.params.id, reason],
        );
        await audit(db, { actorKind: 'staff', actorId: auth.userId, action: 'user.unbanned', targetKind: 'user', targetId: req.params.id });
        return { status: 'active' };
      });
    },
  );
}
