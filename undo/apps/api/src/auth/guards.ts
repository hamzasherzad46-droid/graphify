import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppDeps, AuthContext } from '../context';
import { HttpError, forbidden, unauthorized } from '../errors';
import { lookupSession } from './sessions';
import { formatUtc } from '../mail';
import { UNDERAGE_MESSAGE } from '../age/stripe-identity';

const ACTIVE_TOUCH_MS = 5 * 60 * 1000;
/** How long a passed staff second step lasts for a session. */
export const STAFF_VERIFY_HOURS = 12;

export function bearerToken(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,100})$/.exec(header);
  return m ? m[1]! : null;
}

/** The authenticated caller. Only valid inside handlers protected by a guard. */
export function authOf(req: FastifyRequest): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}

export interface Guards {
  /** Any signed-in account, including unverified and suspended ones (so they can see why). */
  auth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  /** Active, email-verified and age-verified members. */
  member: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  /** Members who have finished onboarding (profile, photo and preferences). */
  onboarded: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  /** Moderators and admins. */
  staff: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  /** Admins only (for example the fairness audit, reviewed outside the team that builds ranking). */
  admin: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

export function createGuards(deps: AppDeps): Guards {
  const lastTouched = new Map<string, number>();

  async function auth(req: FastifyRequest): Promise<void> {
    if (req.auth) return;
    const token = bearerToken(req);
    if (!token) throw unauthorized();
    const ctx = await lookupSession(deps.pool, token);
    if (!ctx) throw unauthorized('Your session has expired. Sign in again.');
    if (ctx.status === 'banned') {
      // Closed because the ID showed they are under 18: say so, every time, so the app can explain
      // however it gets here (the age check screen, or opening the app again later).
      const { rows } = await deps.pool.query<{ failure_reason: string | null }>(
        `select failure_reason from age_checks where user_id = $1 order by created_at desc limit 1`,
        [ctx.userId],
      );
      if (rows[0]?.failure_reason === 'under_18') throw new HttpError(403, 'underage', UNDERAGE_MESSAGE);
      throw forbidden('account_banned', 'This account has been closed.');
    }
    req.auth = ctx;

    const now = Date.now();
    if ((lastTouched.get(ctx.userId) ?? 0) < now - ACTIVE_TOUCH_MS) {
      lastTouched.set(ctx.userId, now);
      if (lastTouched.size > 50_000) lastTouched.clear();
      await deps.pool.query(`update users set last_active_at = now() where id = $1`, [ctx.userId]);
    }
  }

  async function member(req: FastifyRequest): Promise<void> {
    await auth(req);
    const a = req.auth!;
    if (a.status === 'suspended') {
      throw new HttpError(
        403,
        'account_suspended',
        `Your account is suspended${a.suspendedUntil ? ` until ${formatUtc(a.suspendedUntil)}` : ''}.`,
      );
    }
    if (!a.emailVerified) throw forbidden('email_not_verified', 'Verify your email address first.');
    if (!a.ageVerified) throw forbidden('age_not_verified', 'Complete the age check first.');
  }

  async function onboarded(req: FastifyRequest): Promise<void> {
    await member(req);
    const { rows } = await deps.pool.query<{ ok: boolean }>(
      `select exists (select 1 from profiles where user_id = $1)
          and exists (select 1 from discovery_preferences where user_id = $1)
          and exists (select 1 from photos where user_id = $1 and moderation_status <> 'rejected') as ok`,
      [req.auth!.userId],
    );
    if (!rows[0]?.ok) throw forbidden('onboarding_incomplete', 'Finish setting up your profile first.');
  }

  /** Staff membership plus, where required, a recent second step on this session. */
  async function staffRole(req: FastifyRequest): Promise<'moderator' | 'admin'> {
    await auth(req);
    const { rows } = await deps.pool.query<{ role: 'moderator' | 'admin'; set_up: boolean; verified: boolean }>(
      `select sm.role, coalesce(t.confirmed_at is not null, false) as set_up,
              coalesce(s.staff_verified_at > now() - make_interval(hours => $3), false) as verified
         from staff_members sm
         left join staff_two_step t on t.user_id = sm.user_id
         left join sessions s on s.id = $2
        where sm.user_id = $1`,
      [req.auth!.userId, req.auth!.sessionId, STAFF_VERIFY_HOURS],
    );
    const row = rows[0];
    if (!row) throw forbidden('staff_only', 'This area is for UNDO staff only.');
    if (deps.config.staffTwoStep) {
      if (!row.set_up) throw forbidden('staff_two_step_setup', 'Set up two-step sign-in before using staff tools.');
      if (!row.verified) throw forbidden('staff_two_step_required', 'Enter the code from your authenticator app to continue.');
    }
    return row.role;
  }

  async function staff(req: FastifyRequest): Promise<void> {
    await staffRole(req);
  }

  async function admin(req: FastifyRequest): Promise<void> {
    if ((await staffRole(req)) !== 'admin') throw forbidden('admin_only', 'This area is for UNDO administrators only.');
  }

  return { auth, member, onboarded, staff, admin };
}
