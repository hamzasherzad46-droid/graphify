import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { DevelopmentAgeConfirmationInput, isAdult, type AgeCheckStartDto, type AgeCheckStateDto } from '@undo/shared';
import type { AppDeps } from '../context';
import { audit } from '../audit';
import { withTransaction } from '../db';
import { HttpError, conflict, forbidden, notFound } from '../errors';
import { parse, isUuid } from '../lib/validate';
import { loadMe } from '../profiles/me';
import { authOf, type Guards } from '../auth/guards';
import { StripeError } from '../premium/stripe';
import {
  announceUnderage,
  identityClient,
  outcomeOfRow,
  retryMessage,
  STRIPE_AGE_PROVIDER,
  syncStripeCheck,
  UNDERAGE_MESSAGE,
  type IdentityOutcome,
} from './stripe-identity';

/**
 * Age assurance.
 *
 * Two providers. "stripe_identity" checks a photo ID against a live selfie through Stripe Identity
 * (see ./stripe-identity.ts). "development" is a stand-in for local work and test copies: the
 * person re-confirms they are 18+ and the date of birth they registered with is checked again.
 * That is self-declaration, which Ofcom says is NOT highly effective, so the server refuses to
 * start in production with it.
 */
export const DEVELOPMENT_AGE_PROVIDER = {
  id: 'development',
  method: 'self_declaration_development',
  highlyEffective: false,
} as const;

export function ageProvider(config: AppDeps['config']) {
  return config.ageAssuranceProvider === 'stripe_identity' ? STRIPE_AGE_PROVIDER : DEVELOPMENT_AGE_PROVIDER;
}

function providerError(err: unknown): never {
  if (err instanceof HttpError) throw err;
  if (err instanceof StripeError && (err.status === 401 || err.status === 403)) {
    // UNDO's key is wrong or not allowed to read results: nothing the person can fix.
    throw new HttpError(502, 'age_provider_setup', 'The age check can’t finish because of a problem on UNDO’s side, not with your ID. Try again later.');
  }
  if (err instanceof StripeError) {
    throw new HttpError(502, 'age_provider_unavailable', 'The age check service didn’t answer just now. Try again in a minute.');
  }
  throw err;
}

export function registerAgeRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config } = deps;
  const stripe = identityClient(config);

  /** Asks Stripe about a pending check; an underage result closes the account and is reported as 403. */
  async function syncStripe(sessionId: string): Promise<IdentityOutcome> {
    const synced = await syncStripeCheck(deps, stripe!, sessionId).catch(providerError);
    if (!synced) throw notFound('Age check not found.');
    if (synced.outcome.kind === 'underage') {
      await announceUnderage(deps, synced.userId);
      throw new HttpError(403, 'underage', UNDERAGE_MESSAGE);
    }
    return synced.outcome;
  }

  app.post('/v1/age/checks', { preHandler: guards.auth }, async (req): Promise<AgeCheckStartDto> => {
    const auth = authOf(req);
    if (!auth.emailVerified) throw forbidden('email_not_verified', 'Verify your email address first.');
    if (auth.ageVerified) throw conflict('already_verified', 'Your age is already verified.');
    await deps.limiter.hit('age-check', auth.userId, 10, 3600);
    const provider = ageProvider(config);

    if (provider.id === STRIPE_AGE_PROVIDER.id) {
      // An earlier attempt may have finished on Stripe's page without the app hearing about it.
      const earlier = await pool.query<{ ref: string }>(
        `select provider_reference as ref from age_checks
          where user_id = $1 and provider = $2 and status = 'pending' and provider_reference is not null
          order by created_at desc`,
        [auth.userId, provider.id],
      );
      for (const { ref } of earlier.rows) {
        const outcome = await syncStripe(ref);
        if (outcome.kind === 'passed') throw conflict('already_verified', 'Your age is already verified.');
        if (outcome.kind === 'processing') {
          throw conflict('check_processing', 'Stripe is still checking your last attempt. This usually takes a minute or two.');
        }
        if (outcome.kind === 'waiting') {
          // Replaced by the new one. Stripe refuses to cancel a check that has moved on; that's fine.
          await stripe!.cancelVerificationSession(ref).catch(() => undefined);
          await pool.query(
            `update age_checks set status = 'expired', completed_at = now() where provider = $1 and provider_reference = $2 and status = 'pending'`,
            [provider.id, ref],
          );
        }
      }

      const { rows } = await pool.query<{ id: string }>(
        `insert into age_checks (user_id, provider, method) values ($1, $2, $3) returning id`,
        [auth.userId, provider.id, provider.method],
      );
      const checkId = rows[0]!.id;
      let session;
      try {
        session = await stripe!.createVerificationSession({
          userId: auth.userId,
          checkId,
          returnUrl: `${config.publicApiUrl}/onboarding/age-check?check=${checkId}`,
        });
      } catch (err) {
        await pool.query(`update age_checks set status = 'error', completed_at = now() where id = $1`, [checkId]);
        req.log.warn({ err: err instanceof Error ? err.message : String(err) }, 'Stripe Identity: the check could not be started');
        providerError(err);
      }
      await pool.query(`update age_checks set provider_reference = $2 where id = $1`, [checkId, session.id]);
      return {
        checkId,
        provider: provider.id,
        method: provider.method,
        highlyEffective: provider.highlyEffective,
        label: 'Photo ID and selfie check, by Stripe',
        url: session.url,
      };
    }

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
      url: null,
    };
  });

  // Where the newest check stands. The app asks when the age check screen opens and when someone
  // comes back from Stripe's page; a pending Stripe check is brought up to date first.
  app.get('/v1/age/checks/latest', { preHandler: guards.auth }, async (req): Promise<AgeCheckStateDto> => {
    const auth = authOf(req);
    await deps.limiter.hit('age-check-status', auth.userId, 120, 3600);
    const { rows } = await pool.query<{ id: string; provider: string; status: string; failure_reason: string | null; ref: string | null }>(
      `select id, provider, status, failure_reason, provider_reference as ref from age_checks
        where user_id = $1 order by created_at desc limit 1`,
      [auth.userId],
    );
    const row = rows[0];
    let status: AgeCheckStateDto['status'] = 'none';
    let message: string | null = null;
    if (row) {
      let outcome: IdentityOutcome;
      if (row.status === 'error') outcome = { kind: 'retry', code: null };
      else if (row.provider === STRIPE_AGE_PROVIDER.id && row.status === 'pending' && row.ref && stripe) outcome = await syncStripe(row.ref);
      else outcome = outcomeOfRow(row.status, row.failure_reason);
      if (outcome.kind === 'underage') throw new HttpError(403, 'underage', UNDERAGE_MESSAGE);
      status = outcome.kind;
      if (row.status === 'error') {
        status = 'error';
        message = 'The check couldn’t be started. Try again.';
      } else if (outcome.kind === 'retry') {
        message = retryMessage(outcome.code);
      }
    }
    return { checkId: row?.id ?? null, status, message, me: await loadMe(pool, config, auth.userId) };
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
            where a.id = $1 and a.user_id = $2 and a.provider = $3 for update of a`,
          [req.params.id, auth.userId, DEVELOPMENT_AGE_PROVIDER.id],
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
