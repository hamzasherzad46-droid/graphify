import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { DevelopmentAgeConfirmationInput, isAdult } from '@undo/shared';
import type { AppDeps } from '../context';
import { audit } from '../audit';
import { withTransaction } from '../db';
import { HttpError, conflict, forbidden, notFound } from '../errors';
import { parse, isUuid } from '../lib/validate';
import { loadMe } from '../profiles/me';
import { authOf, type Guards } from '../auth/guards';

/**
 * Age assurance.
 *
 * Only a development stand-in exists: the person re-confirms they are 18+, and the date of birth
 * they registered with is checked again. This is self-declaration, which Ofcom says is NOT highly
 * effective age assurance, so the server refuses to start in production with it. A real provider
 * (facial age estimation, digital ID, or similar) plugs in here behind the same check record.
 */
export const DEVELOPMENT_AGE_PROVIDER = {
  id: 'development',
  method: 'self_declaration_development',
  highlyEffective: false,
} as const;

export function registerAgeRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config } = deps;

  app.post('/v1/age/checks', { preHandler: guards.auth }, async (req) => {
    const auth = authOf(req);
    if (!auth.emailVerified) throw forbidden('email_not_verified', 'Verify your email address first.');
    if (auth.ageVerified) throw conflict('already_verified', 'Your age is already verified.');
    await deps.limiter.hit('age-check', auth.userId, 10, 3600);

    const existing = await pool.query<{ id: string }>(
      `select id from age_checks where user_id = $1 and status = 'pending' and provider = $2
        order by created_at desc limit 1`,
      [auth.userId, DEVELOPMENT_AGE_PROVIDER.id],
    );
    const checkId =
      existing.rows[0]?.id ??
      (
        await pool.query<{ id: string }>(
          `insert into age_checks (user_id, provider, method, provider_reference)
           values ($1, $2, $3, $4) returning id`,
          [auth.userId, DEVELOPMENT_AGE_PROVIDER.id, DEVELOPMENT_AGE_PROVIDER.method, randomUUID()],
        )
      ).rows[0]!.id;

    return {
      checkId,
      provider: DEVELOPMENT_AGE_PROVIDER.id,
      method: DEVELOPMENT_AGE_PROVIDER.method,
      highlyEffective: DEVELOPMENT_AGE_PROVIDER.highlyEffective,
      label: 'Development age check — not a real verification',
    };
  });

  app.post<{ Params: { id: string } }>(
    '/v1/age/checks/:id/development-confirm',
    { preHandler: guards.auth },
    async (req) => {
      if (config.env === 'production' || config.ageAssuranceProvider !== 'development') {
        throw notFound();
      }
      const auth = authOf(req);
      if (!isUuid(req.params.id)) throw notFound('Age check not found.');
      parse(DevelopmentAgeConfirmationInput, req.body);

      const passed = await withTransaction(pool, async (db) => {
        const { rows } = await db.query<{ status: string; date_of_birth: string }>(
          `select a.status, u.date_of_birth from age_checks a join users u on u.id = a.user_id
            where a.id = $1 and a.user_id = $2 for update of a`,
          [req.params.id, auth.userId],
        );
        const row = rows[0];
        if (!row) throw notFound('Age check not found.');
        if (row.status !== 'pending') throw conflict('check_closed', 'This age check has already finished.');
        const ok = isAdult(row.date_of_birth);
        await db.query(`update age_checks set status = $2, completed_at = now() where id = $1`, [
          req.params.id,
          ok ? 'passed' : 'failed',
        ]);
        if (ok) {
          await db.query(`update users set age_verified_at = now(), updated_at = now() where id = $1`, [auth.userId]);
        }
        await audit(db, {
          actorKind: 'user',
          actorId: auth.userId,
          action: ok ? 'age.verified' : 'age.failed',
          targetKind: 'age_check',
          targetId: req.params.id,
          metadata: { provider: DEVELOPMENT_AGE_PROVIDER.id, method: DEVELOPMENT_AGE_PROVIDER.method },
        });
        return ok;
      });
      if (!passed) throw new HttpError(403, 'underage', 'UNDO is only for adults aged 18 and over.');
      return loadMe(pool, config, auth.userId);
    },
  );
}
