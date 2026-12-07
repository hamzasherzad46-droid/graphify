import type { AppDeps } from '../context';
import type { Queryable } from '../db';
import { forbidden, notFound } from '../errors';
import { emails } from '../mail';
import { revokeAllSessions } from '../auth/sessions';
import { emailIdentifierHash } from '../auth/routes';
import { publishMatchRemoved, removeMatchBetween, type MatchRecord } from '../matching/routes';
import { audit } from '../audit';
import { cancelLiveSubscriptions } from '../premium/service';
import { stripeFromConfig } from '../premium/stripe';

export type AccountAction = 'warn' | 'suspend' | 'ban';

export interface AccountActionResult {
  targetId: string;
  email: string | null;
  action: AccountAction;
  reason: string;
  suspendedUntil: Date | null;
  removedMatches: MatchRecord[];
}

/**
 * Warns, suspends or bans an account inside the caller's transaction. Staff accounts cannot be
 * actioned: an admin removes their staff access first, so one moderator cannot lock out another.
 * Call notifyAccountAction after commit.
 */
export async function applyAccountAction(
  db: Queryable,
  deps: Pick<AppDeps, 'config'>,
  o: { staffId: string; targetId: string; action: AccountAction; reason: string; suspendDays?: number; banNote: string },
): Promise<AccountActionResult> {
  if (o.targetId === o.staffId) throw forbidden('conflict_of_interest', 'You cannot take action on your own account.');
  const { rows } = await db.query<{ email: string; is_staff: boolean }>(
    `select u.email, exists (select 1 from staff_members s where s.user_id = u.id) as is_staff
       from users u where u.id = $1 for update`,
    [o.targetId],
  );
  const target = rows[0];
  if (!target) throw notFound('Account not found.');
  if (target.is_staff) {
    throw forbidden('staff_target', 'This is a staff account. An admin must remove its staff access before it can be actioned.');
  }

  const removedMatches: MatchRecord[] = [];
  let suspendedUntil: Date | null = null;
  if (o.action === 'suspend') {
    const r = await db.query<{ until: Date }>(
      `update users set status = 'suspended', suspended_until = now() + make_interval(days => $2), updated_at = now()
        where id = $1 and status <> 'banned' returning suspended_until as until`,
      [o.targetId, o.suspendDays ?? 1],
    );
    suspendedUntil = r.rows[0]?.until ?? null;
  }
  if (o.action === 'ban') {
    await db.query(`update users set status = 'banned', suspended_until = null, updated_at = now() where id = $1`, [o.targetId]);
    await db.query(
      `insert into banned_identifiers (kind, value_hash, reason) values ('email', $1, $2) on conflict do nothing`,
      [emailIdentifierHash(deps.config.appSecret, target.email), o.banNote],
    );
    await revokeAllSessions(db, o.targetId);
    const others = await db.query<{ other: string }>(
      `select case when user_low = $1 then user_high else user_low end as other
         from matches where $1 in (user_low, user_high)`,
      [o.targetId],
    );
    for (const x of others.rows) {
      const removed = await removeMatchBetween(db, o.targetId, x.other);
      if (removed) removedMatches.push(removed);
    }
  }
  return { targetId: o.targetId, email: target.email, action: o.action, reason: o.reason, suspendedUntil, removedMatches };
}

/**
 * After commit: signs a banned person out everywhere, ends their matches live, cancels any Premium
 * subscription (a banned account can't use it or reach the page to cancel it), and emails them.
 */
export async function notifyAccountAction(deps: AppDeps, r: AccountActionResult): Promise<void> {
  const send = async (m: { subject: string; text: string }) => {
    if (r.email) await deps.mailer.send({ to: r.email, ...m }).catch(() => undefined);
  };
  if (r.action === 'ban') {
    await deps.pubsub.publish(r.targetId, { kind: 'revoke', sessionId: null });
    for (const m of r.removedMatches) await publishMatchRemoved(deps, m);
    try {
      const cancelled = await cancelLiveSubscriptions(deps.pool, stripeFromConfig(deps.config), r.targetId);
      if (cancelled) {
        await audit(deps.pool, { actorKind: 'system', actorId: null, action: 'premium.cancelled_for_ban', targetKind: 'user', targetId: r.targetId });
      }
    } catch (err) {
      // Shown in the audit log and on the account in the console, so staff can cancel it in Stripe.
      await audit(deps.pool, {
        actorKind: 'system',
        actorId: null,
        action: 'premium.cancel_failed',
        targetKind: 'user',
        targetId: r.targetId,
        metadata: { error: err instanceof Error ? err.message : 'unknown' },
      }).catch(() => undefined);
    }
    await send(emails.banned(r.reason));
  } else if (r.action === 'suspend' && r.suspendedUntil) {
    await send(emails.suspended(r.reason, r.suspendedUntil));
  } else if (r.action === 'warn') {
    await send(emails.warning(r.reason));
  }
}
