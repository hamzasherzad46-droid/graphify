import type { Config } from '../config';
import type { Queryable } from '../db';

/**
 * Blind Date and Right Now are for verified people only: a passed Stripe Identity check (a photo ID
 * matched to a live selfie). Outside production, the development stand-in counts too, so a test copy
 * can be tried; production refuses to start with the stand-in (config.ts).
 */
export async function isVerifiedPerson(db: Queryable, config: Pick<Config, 'env'>, userId: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(
    `select exists (
       select 1 from age_checks
        where user_id = $1 and status = 'passed'
          and (provider = 'stripe_identity' or ($2 and provider = 'development'))
     ) as ok`,
    [userId, config.env !== 'production'],
  );
  return rows[0]?.ok ?? false;
}

export const NOT_VERIFIED_MESSAGE = 'This is for verified members only. Complete the ID check first.';
