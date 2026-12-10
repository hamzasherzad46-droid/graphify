import { isAdult, parseIsoDate } from '@undo/shared';
import type { AppDeps } from '../context';
import type { Config } from '../config';
import { withTransaction } from '../db';
import { audit } from '../audit';
import { HttpError } from '../errors';
import { emailIdentifierHash } from '../auth/routes';
import { StripeClient, StripeError, type StripeVerificationSession } from '../premium/stripe';

/**
 * Age assurance through Stripe Identity: a photo ID (passport, driving licence or national ID
 * card) photographed live, and a selfie that has to match the photo on it. This is photo-ID
 * matching, one of the methods Ofcom lists as capable of being highly effective age assurance.
 *
 * UNDO keeps only the result, Stripe's error code when an attempt fails, and the date of birth
 * on the ID (which replaces the one typed at sign-up, so the age on a profile is the real one).
 * The images stay with Stripe.
 */
export const STRIPE_AGE_PROVIDER = {
  id: 'stripe_identity',
  method: 'photo_id_matching',
  highlyEffective: true,
} as const;

/** Stripe's codes for an ID that belongs to someone too young: the account is closed. */
const UNDERAGE_CODES = new Set(['under_supported_age']);

/** What to tell someone whose attempt didn't pass, by Stripe's error code. They can try again. */
const RETRY_MESSAGES: Record<string, string> = {
  abandoned: 'The check wasn’t finished. Start again when you’re ready.',
  consent_declined: 'The check needs your agreement to look at your ID and selfie. Start again if you change your mind.',
  country_not_supported: 'Stripe can’t check an ID from that country. Try a different ID, such as a passport.',
  device_not_supported: 'This device couldn’t take the photos. Try again on a phone with a camera.',
  document_expired: 'That ID has expired. Try again with one that’s still valid.',
  document_type_not_supported: 'That kind of ID isn’t accepted. Use a passport, driving licence or national ID card.',
  document_unverified_other:
    'Stripe couldn’t check that ID. Make sure all of it is in the photo, in good light and without glare, then try again.',
  selfie_document_missing_photo: 'That ID has no photo of your face. Use one that does.',
  selfie_face_mismatch: 'Your selfie didn’t match the photo on your ID. Try again in good light, facing the camera, without sunglasses or a hat.',
  selfie_manipulated: 'The selfie couldn’t be accepted. Take it live with your camera, without filters, and try again.',
  selfie_unverified_other: 'Stripe couldn’t check your selfie. Try again in good light, facing the camera.',
};
export const DEFAULT_RETRY_MESSAGE = 'Stripe couldn’t complete the check. Try again.';
export const UNDERAGE_MESSAGE = 'Your ID shows you’re under 18. UNDO is only for adults, so this account has been closed.';

export function retryMessage(code: string | null): string {
  return (code && RETRY_MESSAGES[code]) || DEFAULT_RETRY_MESSAGE;
}

export function identityClient(config: Pick<Config, 'ageIdentity'>): StripeClient | null {
  return config.ageIdentity ? new StripeClient(config.ageIdentity.key, config.ageIdentity.apiBase) : null;
}

/** Where a check stands after asking Stripe. */
export type IdentityOutcome =
  | { kind: 'waiting' }
  | { kind: 'processing' }
  | { kind: 'passed' }
  | { kind: 'retry'; code: string | null }
  | { kind: 'expired' }
  | { kind: 'underage' };

/** "YYYY-MM-DD" from Stripe's verified date of birth, or null when any part is missing. */
export function dobFromStripe(dob: { day: number | null; month: number | null; year: number | null } | null | undefined): string | null {
  if (!dob?.year || !dob.month || !dob.day) return null;
  const iso = `${String(dob.year).padStart(4, '0')}-${String(dob.month).padStart(2, '0')}-${String(dob.day).padStart(2, '0')}`;
  return parseIsoDate(iso) ? iso : null;
}

/**
 * Asks Stripe how a check went and records the answer. Safe to repeat and to run at the same time
 * as a webhook for the same check: the row is locked and only a pending check changes. Returns
 * null when no check here belongs to that Stripe session. The caller announces an underage
 * outcome (the account is closed and signed out inside this transaction).
 */
export async function syncStripeCheck(
  deps: Pick<AppDeps, 'pool' | 'config'>,
  client: StripeClient,
  sessionId: string,
): Promise<{ userId: string; outcome: IdentityOutcome } | null> {
  const session = await client.getVerificationSession(sessionId);
  return withTransaction(deps.pool, async (db) => {
    const { rows } = await db.query<{
      id: string;
      user_id: string;
      status: string;
      failure_reason: string | null;
      email: string;
      user_status: string;
      age_verified_at: Date | null;
      date_of_birth: string;
    }>(
      `select a.id, a.user_id, a.status, a.failure_reason, u.email, u.status as user_status, u.age_verified_at,
              to_char(u.date_of_birth, 'YYYY-MM-DD') as date_of_birth
         from age_checks a join users u on u.id = a.user_id
        where a.provider = $1 and a.provider_reference = $2
        for update of a, u`,
      [STRIPE_AGE_PROVIDER.id, sessionId],
    );
    const row = rows[0];
    if (!row) return null;
    const result = (outcome: IdentityOutcome) => ({ userId: row.user_id, outcome });

    if (row.status !== 'pending') return result(outcomeOfRow(row.status, row.failure_reason));
    const close = async (status: 'passed' | 'failed' | 'expired', reason: string | null = null) => {
      await db.query(`update age_checks set status = $2, failure_reason = $3, completed_at = now() where id = $1`, [row.id, status, reason]);
    };
    // A second check finishing after the first one passed, or an account closed meanwhile.
    if (row.age_verified_at || row.user_status === 'banned') {
      await close('expired');
      return result(row.age_verified_at ? { kind: 'passed' } : { kind: 'expired' });
    }

    const underage = async (detail: Record<string, unknown>) => {
      await close('failed', 'under_18');
      await db.query(`update users set status = 'banned', suspended_until = null, updated_at = now() where id = $1`, [row.user_id]);
      await db.query(`insert into banned_identifiers (kind, value_hash, reason) values ('email', $1, $2) on conflict do nothing`, [
        emailIdentifierHash(deps.config.appSecret, row.email),
        'Age check: the ID shows the person is under 18',
      ]);
      // Sessions are left in place, refused with this reason (see the auth guard), so the app can tell
      // the person why rather than just signing them out. Open connections are closed by announceUnderage.
      await audit(db, {
        actorKind: 'system',
        actorId: null,
        action: 'age.under_18',
        targetKind: 'user',
        targetId: row.user_id,
        metadata: { checkId: row.id, provider: STRIPE_AGE_PROVIDER.id, testMode: !session.livemode, ...detail },
      });
      return result({ kind: 'underage' });
    };

    switch (session.status) {
      case 'verified': {
        const dob = dobFromStripe(session.verified_outputs?.dob);
        if (!dob) {
          // Left pending: it completes once the key is allowed to read the result.
          throw new HttpError(
            502,
            'age_result_unreadable',
            'Stripe confirmed the ID but didn’t share the date of birth on it, so the check can’t finish yet. The UNDO team has been told.',
          );
        }
        if (!isAdult(dob)) return underage({ source: 'date_of_birth' });
        await close('passed');
        // Test mode IDs carry made-up dates of birth, so only a live check replaces the typed one.
        const replace = session.livemode && dob !== row.date_of_birth;
        await db.query(
          `update users set age_verified_at = now(), date_of_birth = case when $2 then $3::date else date_of_birth end, updated_at = now()
            where id = $1`,
          [row.user_id, replace, dob],
        );
        await audit(db, {
          actorKind: 'user',
          actorId: row.user_id,
          action: 'age.verified',
          targetKind: 'age_check',
          targetId: row.id,
          metadata: {
            provider: STRIPE_AGE_PROVIDER.id,
            method: STRIPE_AGE_PROVIDER.method,
            testMode: !session.livemode,
            dateOfBirthCorrected: replace,
          },
        });
        return result({ kind: 'passed' });
      }
      case 'requires_input': {
        const code = session.last_error?.code ?? null;
        if (!session.last_error) return result({ kind: 'waiting' });
        if (code && UNDERAGE_CODES.has(code)) return underage({ source: code });
        await close('failed', code ?? 'unknown');
        await audit(db, {
          actorKind: 'user',
          actorId: row.user_id,
          action: 'age.failed',
          targetKind: 'age_check',
          targetId: row.id,
          metadata: { provider: STRIPE_AGE_PROVIDER.id, code, testMode: !session.livemode },
        });
        return result({ kind: 'retry', code });
      }
      case 'processing':
        return result({ kind: 'processing' });
      case 'canceled':
        await close('expired');
        return result({ kind: 'expired' });
      default:
        return result({ kind: 'processing' });
    }
  });
}

export function outcomeOfRow(status: string, failureReason: string | null): IdentityOutcome {
  if (status === 'passed') return { kind: 'passed' };
  if (status === 'failed') return failureReason === 'under_18' ? { kind: 'underage' } : { kind: 'retry', code: failureReason };
  if (status === 'pending') return { kind: 'waiting' };
  return { kind: 'expired' };
}

/** After an underage outcome commits: closes the person's open connections at once. */
export async function announceUnderage(deps: Pick<AppDeps, 'pubsub'>, userId: string): Promise<void> {
  await deps.pubsub.publish(userId, { kind: 'revoke', sessionId: null }).catch(() => undefined);
}

/** For the Stripe webhook: brings the check up to date; problems are logged, not thrown. */
export async function handleIdentityEvent(
  deps: Pick<AppDeps, 'pool' | 'config' | 'pubsub'>,
  sessionId: string,
  log: { warn: (o: object, msg: string) => void },
): Promise<void> {
  const client = identityClient(deps.config);
  if (!client) return;
  try {
    const synced = await syncStripeCheck(deps, client, sessionId);
    if (synced?.outcome.kind === 'underage') await announceUnderage(deps, synced.userId);
  } catch (err) {
    if (err instanceof StripeError && err.status === 404) return;
    log.warn({ sessionId, err: err instanceof Error ? err.message : String(err) }, 'Stripe Identity webhook: the check could not be updated');
    if (err instanceof HttpError) return;
    throw err;
  }
}

export type { StripeVerificationSession };
