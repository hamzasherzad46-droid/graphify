import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  StaffTwoStepCodeInput,
  StaffTwoStepSetupInput,
  StaffTwoStepVerifyInput,
  type StaffRecoveryCodesDto,
  type StaffTwoStepDto,
  type StaffTwoStepSetupDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { HttpError, conflict, forbidden } from '../errors';
import { parse } from '../lib/validate';
import { audit } from '../audit';
import { authOf, STAFF_VERIFY_HOURS, type Guards } from '../auth/guards';
import { verifyPassword } from '../auth/passwords';
import {
  base32Encode,
  decryptTotpSecret,
  encryptTotpSecret,
  matchTotp,
  newRecoveryCodes,
  newTotpSecret,
  otpauthUrl,
  recoveryCodeHash,
} from '../auth/totp';

interface StaffStateRow {
  role: 'moderator' | 'admin';
  secret: Buffer | null;
  confirmed: boolean;
  last_used_step: string | null;
  verified_until: Date | null;
  codes_left: number;
}

async function loadState(db: Queryable, userId: string, sessionId: string): Promise<StaffStateRow | null> {
  const { rows } = await db.query<StaffStateRow>(
    `select sm.role, t.secret, coalesce(t.confirmed_at is not null, false) as confirmed, t.last_used_step::text,
            (select s.staff_verified_at + make_interval(hours => $3) from sessions s
              where s.id = $2 and s.staff_verified_at > now() - make_interval(hours => $3)) as verified_until,
            (select count(*)::int from staff_recovery_codes c where c.user_id = sm.user_id and c.used_at is null) as codes_left
       from staff_members sm left join staff_two_step t on t.user_id = sm.user_id
      where sm.user_id = $1`,
    [userId, sessionId, STAFF_VERIFY_HOURS],
  );
  return rows[0] ?? null;
}

/** Revokes every session's second step for a person (used when their staff access changes). */
export async function clearStaffVerification(db: Queryable, userId: string): Promise<void> {
  await db.query(`update sessions set staff_verified_at = null where user_id = $1 and staff_verified_at is not null`, [userId]);
}

/** Removes someone's authenticator and recovery codes, so they must set two-step sign-in up again. */
export async function resetStaffTwoStep(db: Queryable, userId: string): Promise<void> {
  await db.query(`delete from staff_two_step where user_id = $1`, [userId]);
  await db.query(`delete from staff_recovery_codes where user_id = $1`, [userId]);
  await clearStaffVerification(db, userId);
}

export function registerStaffTwoStepRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;

  async function requireState(req: FastifyRequest): Promise<StaffStateRow> {
    const auth = authOf(req);
    const state = await loadState(pool, auth.userId, auth.sessionId);
    if (!state) throw forbidden('staff_only', 'This area is for UNDO staff only.');
    return state;
  }

  function toDto(s: StaffStateRow): StaffTwoStepDto {
    const verified = s.verified_until !== null;
    return {
      role: s.role,
      required: config.staffTwoStep,
      setUp: s.confirmed,
      verified,
      verifiedUntil: s.verified_until?.toISOString() ?? null,
      recoveryCodesLeft: s.codes_left,
    };
  }

  async function markVerified(db: Queryable, sessionId: string): Promise<void> {
    await db.query(`update sessions set staff_verified_at = now() where id = $1`, [sessionId]);
  }

  app.get('/v1/staff/two-step', { preHandler: guards.auth }, async (req): Promise<StaffTwoStepDto> => {
    return toDto(await requireState(req));
  });

  // Step 1: a new secret for the authenticator app. Asks for the password again, so a stolen
  // session token alone cannot attach someone else's authenticator.
  app.post('/v1/staff/two-step/setup', { preHandler: guards.auth }, async (req): Promise<StaffTwoStepSetupDto> => {
    const auth = authOf(req);
    await limiter.hit('two-step-setup', auth.userId, 10, 3600);
    const state = await requireState(req);
    if (state.confirmed) throw conflict('two_step_set_up', 'Two-step sign-in is already set up for this account.');
    const { password } = parse(StaffTwoStepSetupInput, req.body);
    const { rows } = await pool.query<{ password_hash: string }>(`select password_hash from users where id = $1`, [auth.userId]);
    if (!rows[0] || !(await verifyPassword(rows[0].password_hash, password))) {
      throw new HttpError(401, 'invalid_credentials', 'That password is incorrect.');
    }
    const secret = newTotpSecret();
    await pool.query(
      `insert into staff_two_step (user_id, secret) values ($1, $2)
       on conflict (user_id) do update set secret = excluded.secret, created_at = now() where staff_two_step.confirmed_at is null`,
      [auth.userId, encryptTotpSecret(config.appSecret, secret)],
    );
    await audit(pool, { actorKind: 'staff', actorId: auth.userId, action: 'staff.two_step.setup_started' });
    return { secret: base32Encode(secret), otpauthUrl: otpauthUrl(secret, auth.email) };
  });

  // Step 2: the first code from the app confirms it. Returns ten single-use recovery codes, shown once.
  app.post('/v1/staff/two-step/confirm', { preHandler: guards.auth }, async (req): Promise<StaffRecoveryCodesDto> => {
    const auth = authOf(req);
    await limiter.hit('two-step-code', auth.userId, 10, 900);
    const state = await requireState(req);
    if (state.confirmed) throw conflict('two_step_set_up', 'Two-step sign-in is already set up for this account.');
    if (!state.secret) throw conflict('two_step_not_started', 'Start setting up two-step sign-in first.');
    const { code } = parse(StaffTwoStepCodeInput, req.body);
    const step = matchTotp(decryptTotpSecret(config.appSecret, state.secret), code, Date.now(), 0);
    if (step === null) {
      throw new HttpError(400, 'invalid_code', 'That code is not right. Check the time on your phone is set automatically, then try the newest code.');
    }
    const codes = newRecoveryCodes();
    await withTransaction(pool, async (db) => {
      const done = await db.query(
        `update staff_two_step set confirmed_at = now(), last_used_step = $2 where user_id = $1 and confirmed_at is null`,
        [auth.userId, step],
      );
      if (!done.rowCount) throw conflict('two_step_set_up', 'Two-step sign-in is already set up for this account.');
      await db.query(`delete from staff_recovery_codes where user_id = $1`, [auth.userId]);
      for (const c of codes) {
        await db.query(`insert into staff_recovery_codes (user_id, code_hash) values ($1, $2)`, [
          auth.userId,
          recoveryCodeHash(config.appSecret, c),
        ]);
      }
      await markVerified(db, auth.sessionId);
      await audit(db, { actorKind: 'staff', actorId: auth.userId, action: 'staff.two_step.set_up' });
    });
    return { recoveryCodes: codes };
  });

  // Each sign-in on a new session (and every 12 hours): a code from the app, or a recovery code.
  app.post('/v1/staff/two-step/verify', { preHandler: guards.auth }, async (req): Promise<StaffTwoStepDto> => {
    const auth = authOf(req);
    await limiter.hit('two-step-code', auth.userId, 10, 900);
    const state = await requireState(req);
    if (!state.confirmed || !state.secret) throw conflict('two_step_not_set_up', 'Set up two-step sign-in first.');
    const input = parse(StaffTwoStepVerifyInput, req.body);

    let ok = false;
    let method: 'code' | 'recovery_code' = 'code';
    if (input.code) {
      const step = matchTotp(decryptTotpSecret(config.appSecret, state.secret), input.code, Date.now(), Number(state.last_used_step ?? 0));
      if (step !== null) {
        // Only one request can claim a given step, so a code cannot be replayed.
        const claimed = await pool.query(
          `update staff_two_step set last_used_step = $2 where user_id = $1 and last_used_step < $2`,
          [auth.userId, step],
        );
        ok = (claimed.rowCount ?? 0) > 0;
      }
    } else if (input.recoveryCode) {
      method = 'recovery_code';
      const used = await pool.query(
        `update staff_recovery_codes set used_at = now() where user_id = $1 and code_hash = $2 and used_at is null`,
        [auth.userId, recoveryCodeHash(config.appSecret, input.recoveryCode)],
      );
      ok = (used.rowCount ?? 0) > 0;
    }

    if (!ok) {
      await audit(pool, { actorKind: 'staff', actorId: auth.userId, action: 'staff.two_step.failed', metadata: { method } });
      throw new HttpError(
        400,
        'invalid_code',
        method === 'code'
          ? 'That code is not right, or has already been used. Wait for the next code and try again.'
          : 'That recovery code is not right, or has already been used.',
      );
    }
    await markVerified(pool, auth.sessionId);
    await audit(pool, { actorKind: 'staff', actorId: auth.userId, action: 'staff.two_step.verified', metadata: { method } });
    return toDto((await loadState(pool, auth.userId, auth.sessionId))!);
  });
}
