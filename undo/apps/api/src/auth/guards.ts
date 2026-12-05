import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppDeps, AuthContext } from '../context';
import { HttpError, forbidden, unauthorized } from '../errors';
import { lookupSession } from './sessions';
import { formatUtc } from '../mail';

const ACTIVE_TOUCH_MS = 5 * 60 * 1000;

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
    if (ctx.status === 'banned') throw forbidden('account_banned', 'This account has been closed.');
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

  async function staff(req: FastifyRequest): Promise<void> {
    await auth(req);
    const { rows } = await deps.pool.query(`select role from staff_members where user_id = $1`, [req.auth!.userId]);
    if (!rows[0]) throw forbidden('staff_only', 'This area is for UNDO staff only.');
  }

  async function admin(req: FastifyRequest): Promise<void> {
    await auth(req);
    const { rows } = await deps.pool.query(`select role from staff_members where user_id = $1`, [req.auth!.userId]);
    if (rows[0]?.role !== 'admin') throw forbidden('admin_only', 'This area is for UNDO administrators only.');
  }

  return { auth, member, onboarded, staff, admin };
}
