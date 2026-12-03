import type { Queryable } from '../db';
import { randomToken, sha256 } from '../lib/crypto';
import type { AuthContext } from '../context';

const IDLE_DAYS = 30;
const ABSOLUTE_DAYS = 90;
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export interface NewSession {
  token: string;
  sessionId: string;
  expiresAt: Date;
}

/** Sessions are opaque random tokens; only their SHA-256 hash is stored. */
export async function createSession(db: Queryable, userId: string, userAgent: string | undefined): Promise<NewSession> {
  const token = randomToken(32);
  const { rows } = await db.query<{ id: string; expires_at: Date }>(
    `insert into sessions (user_id, token_hash, expires_at, user_agent)
     values ($1, $2, now() + make_interval(days => $3), $4)
     returning id, expires_at`,
    [userId, sha256(token), IDLE_DAYS, userAgent?.slice(0, 300) ?? null],
  );
  const row = rows[0]!;
  return { token, sessionId: row.id, expiresAt: row.expires_at };
}

interface SessionRow {
  session_id: string;
  user_id: string;
  last_used_at: Date;
  email: string;
  status: 'active' | 'suspended' | 'banned';
  suspended_until: Date | null;
  email_verified_at: Date | null;
  age_verified_at: Date | null;
}

/**
 * Resolves a bearer token. Sessions slide: each use (at most hourly) pushes expiry out by
 * 30 days, but never beyond 90 days from sign-in.
 */
export async function lookupSession(db: Queryable, token: string): Promise<AuthContext | null> {
  if (!token || token.length > 100) return null;
  const { rows } = await db.query<SessionRow>(
    `select s.id as session_id, s.user_id, s.last_used_at, u.email, u.status, u.suspended_until,
            u.email_verified_at, u.age_verified_at
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now()
        and s.created_at > now() - make_interval(days => $2)`,
    [sha256(token), ABSOLUTE_DAYS],
  );
  const row = rows[0];
  if (!row) return null;

  if (Date.now() - row.last_used_at.getTime() > TOUCH_INTERVAL_MS) {
    await db.query(
      `update sessions set last_used_at = now(),
              expires_at = least(now() + make_interval(days => $2), created_at + make_interval(days => $3))
        where id = $1`,
      [row.session_id, IDLE_DAYS, ABSOLUTE_DAYS],
    );
  }

  let status = row.status;
  let suspendedUntil = row.suspended_until;
  if (status === 'suspended' && suspendedUntil && suspendedUntil.getTime() <= Date.now()) {
    // Suspension has run out: reinstate lazily.
    await db.query(
      `update users set status = 'active', suspended_until = null, updated_at = now()
        where id = $1 and status = 'suspended' and suspended_until <= now()`,
      [row.user_id],
    );
    status = 'active';
    suspendedUntil = null;
  }

  return {
    userId: row.user_id,
    sessionId: row.session_id,
    email: row.email,
    status,
    suspendedUntil,
    emailVerified: row.email_verified_at !== null,
    ageVerified: row.age_verified_at !== null,
  };
}

export async function revokeSession(db: Queryable, sessionId: string): Promise<void> {
  await db.query(`update sessions set revoked_at = now() where id = $1 and revoked_at is null`, [sessionId]);
}

export async function revokeAllSessions(db: Queryable, userId: string): Promise<void> {
  await db.query(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null`, [userId]);
}
