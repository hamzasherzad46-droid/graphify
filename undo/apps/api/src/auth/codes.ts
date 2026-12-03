import type { Pool } from '../db';
import { withTransaction } from '../db';
import { HttpError, badRequest } from '../errors';
import { hmac, randomCode, safeEqual } from '../lib/crypto';

export type CodePurpose = 'verify_email' | 'reset_password';

const TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;

function codeHash(secret: string, purpose: CodePurpose, userId: string, code: string): Buffer {
  return hmac(secret, `${purpose}:${userId}:${code}`);
}

/**
 * Issues a new single-use code and supersedes any earlier one. Returns null (and issues
 * nothing) if a code for the same purpose was issued less than a minute ago.
 */
export async function issueCode(
  pool: Pool,
  secret: string,
  userId: string,
  purpose: CodePurpose,
): Promise<{ code: string } | { retryAfterSeconds: number }> {
  return withTransaction(pool, async (db) => {
    // Serialise issuing per user so two requests cannot both pass the resend check.
    await db.query(`select 1 from users where id = $1 for update`, [userId]);
    const recent = await db.query<{ wait: number }>(
      `select ceil(extract(epoch from (created_at + make_interval(secs => $3) - now())))::int as wait
         from one_time_codes
        where user_id = $1 and purpose = $2 and created_at > now() - make_interval(secs => $3)
        order by created_at desc limit 1`,
      [userId, purpose, RESEND_SECONDS],
    );
    if (recent.rows[0]) return { retryAfterSeconds: Math.max(1, recent.rows[0].wait) };

    await db.query(
      `update one_time_codes set consumed_at = now()
        where user_id = $1 and purpose = $2 and consumed_at is null`,
      [userId, purpose],
    );
    const code = randomCode();
    await db.query(
      `insert into one_time_codes (user_id, purpose, code_hash, expires_at)
       values ($1, $2, $3, now() + make_interval(mins => $4))`,
      [userId, purpose, codeHash(secret, purpose, userId, code), TTL_MINUTES],
    );
    return { code };
  });
}

const INVALID = 'That code is incorrect or has expired. Request a new one.';

/** Consumes a code. Each code allows five attempts; the row is locked to stop parallel guessing. */
export async function consumeCode(
  pool: Pool,
  secret: string,
  userId: string,
  purpose: CodePurpose,
  code: string,
): Promise<void> {
  const outcome = await withTransaction(pool, async (db) => {
    const { rows } = await db.query<{ id: string; code_hash: Buffer; attempts: number; expired: boolean }>(
      `select id, code_hash, attempts, expires_at <= now() as expired
         from one_time_codes
        where user_id = $1 and purpose = $2 and consumed_at is null
        order by created_at desc limit 1
        for update`,
      [userId, purpose],
    );
    const row = rows[0];
    if (!row || row.expired) return 'invalid' as const;
    if (row.attempts >= MAX_ATTEMPTS) return 'locked' as const;
    if (!safeEqual(row.code_hash, codeHash(secret, purpose, userId, code))) {
      await db.query(`update one_time_codes set attempts = attempts + 1 where id = $1`, [row.id]);
      return row.attempts + 1 >= MAX_ATTEMPTS ? ('locked' as const) : ('invalid' as const);
    }
    await db.query(`update one_time_codes set consumed_at = now() where id = $1`, [row.id]);
    return 'ok' as const;
  });
  if (outcome === 'locked') {
    throw new HttpError(400, 'code_locked', 'Too many incorrect attempts. Request a new code.');
  }
  if (outcome === 'invalid') throw badRequest('code_invalid', INVALID);
}
