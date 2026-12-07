import type { PremiumBenefitDto, PremiumPlanDto, PremiumStatusDto } from '@undo/shared';
import type { Config } from '../config';
import type { Queryable } from '../db';
import { RANGE } from '../discovery/range';
import { idOf, StripeError, type StripeClient, type StripePrice, type StripeSubscription } from './stripe';

/**
 * Stripe statuses that keep Premium on until the paid period ends. "past_due" is a failed renewal
 * that Stripe is still retrying: Premium stays on meanwhile, and the person is told to fix the
 * payment. Stripe's settings decide what happens when the retries run out (see docs/10-roadmap.md).
 */
export const ENTITLED_STATUSES = ['active', 'trialing', 'past_due'] as const;

/** Subscriptions Stripe can still charge, so they must be cancelled before an account is deleted. */
export const LIVE_STATUSES = ['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused'] as const;

export const NO_PREMIUM: PremiumStatusDto = {
  active: false,
  source: null,
  until: null,
  renews: false,
  manageable: false,
  problem: null,
};

/** Worked out from the stored rows each time, so it can't drift from what Stripe last told us. */
export async function premiumStatus(db: Queryable, userId: string): Promise<PremiumStatusDto> {
  const subs = await db.query<{
    store: string;
    status: string;
    until: Date;
    cancel_at_period_end: boolean;
    cancel_at: Date | null;
  }>(
    `select store, status, cancel_at_period_end, cancel_at,
            case when cancel_at is not null and cancel_at < current_period_end then cancel_at else current_period_end end as until
       from subscriptions
      where user_id = $1 and status = any($2::text[]) and current_period_end > now()
        and (cancel_at is null or cancel_at > now())
      order by until desc`,
    [userId, ENTITLED_STATUSES],
  );
  const manageable = (await db.query(`select 1 from billing_customers where user_id = $1`, [userId])).rowCount! > 0;
  const sub = subs.rows[0];
  if (sub) {
    return {
      active: true,
      source: 'subscription',
      until: sub.until.toISOString(),
      renews: !sub.cancel_at_period_end && sub.cancel_at === null && sub.status !== 'past_due',
      manageable: manageable && sub.store === 'stripe',
      problem: subs.rows.some((s) => s.status === 'past_due') ? 'payment_failed' : null,
    };
  }
  const grant = await db.query<{ expires_at: Date }>(
    `select max(expires_at) as expires_at from premium_grants
      where user_id = $1 and revoked_at is null and expires_at > now() having count(*) > 0`,
    [userId],
  );
  if (grant.rows[0]) {
    return { ...NO_PREMIUM, active: true, source: 'staff_grant', until: grant.rows[0].expires_at.toISOString(), manageable };
  }
  return { ...NO_PREMIUM, manageable };
}

export async function hasPremium(db: Queryable, userId: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(
    `select exists (
       select 1 from subscriptions
        where user_id = $1 and status = any($2::text[]) and current_period_end > now() and (cancel_at is null or cancel_at > now())
     ) or exists (
       select 1 from premium_grants where user_id = $1 and revoked_at is null and expires_at > now()
     ) as ok`,
    [userId, ENTITLED_STATUSES],
  );
  return rows[0]!.ok;
}

/** Only what Premium really changes here, worded so nobody expects more than they get. */
export function premiumBenefits(config: Config): PremiumBenefitDto[] {
  const benefits: PremiumBenefitDto[] = [
    {
      id: 'extra_spins',
      title: `${config.wheel.premiumDailySpins} wheel spins a day`,
      detail: `Instead of ${config.wheel.dailyFreeSpins}. Spins come back at midnight. More spins means more people to look at, not more matches.`,
    },
  ];
  if (config.discoveryRange.enabled) {
    benefits.push({
      id: 'wider_range',
      title: 'A wider discovery range',
      detail: `Discover and the wheel can show you people up to ${RANGE.premiumBandsAbove} bands above your own private range, as well as everyone they already show you. It changes who you can be shown, not who sees you, and it doesn’t make anyone like you back.`,
    });
  }
  return benefits;
}

export const PREMIUM_TERMS = [
  'Premium renews automatically at the end of each period, at the price shown, until you cancel.',
  'You can cancel at any time in “Manage Premium”. It stays on until the end of the period you’ve paid for.',
  'Safety features (blocking, reporting, unmatching and safety settings) are free for everyone and always will be.',
  'Premium never buys matches, likes, replies or a higher place in anyone’s Discover.',
];

function formatPrice(amountMinor: number, currency: string): string {
  const fmt = new Intl.NumberFormat('en-GB', { style: 'currency', currency });
  const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
  return fmt.format(amountMinor / 10 ** digits);
}

/** A price we can honestly offer: active, a fixed recurring amount, for an active product. */
export function toPlan(price: StripePrice): PremiumPlanDto | null {
  if (!price.active || price.type !== 'recurring' || !price.recurring || price.unit_amount === null) return null;
  if (price.recurring.usage_type && price.recurring.usage_type !== 'licensed') return null;
  const product = typeof price.product === 'string' ? null : price.product;
  if (!product || product.active === false) return null;
  const currency = price.currency.toUpperCase();
  return {
    priceId: price.id,
    name: product.name,
    amountMinor: price.unit_amount,
    currency,
    priceLabel: formatPrice(price.unit_amount, currency),
    interval: price.recurring.interval,
    intervalCount: price.recurring.interval_count,
    taxIncluded: price.tax_behavior === 'inclusive',
  };
}

const PLAN_CACHE_MS = 10 * 60_000;

/** The plans in STRIPE_PRICES, read from Stripe (never stored or typed in here), cached briefly. */
export class PlanCatalogue {
  private cached: { at: number; plans: PremiumPlanDto[] } | null = null;
  private loading: Promise<PremiumPlanDto[]> | null = null;

  constructor(
    private readonly stripe: StripeClient,
    private readonly priceIds: string[],
    private readonly log: { warn: (obj: unknown, msg: string) => void },
  ) {}

  /** Null when Stripe can't be reached and nothing has been loaded yet. */
  async plans(): Promise<PremiumPlanDto[] | null> {
    if (this.cached && Date.now() - this.cached.at < PLAN_CACHE_MS) return this.cached.plans;
    this.loading ??= this.load().finally(() => (this.loading = null));
    try {
      return await this.loading;
    } catch (err) {
      this.log.warn({ err }, 'Premium plans could not be loaded from Stripe');
      // The last good copy is still right unless someone changed the prices in the last few minutes.
      return this.cached?.plans ?? null;
    }
  }

  private async load(): Promise<PremiumPlanDto[]> {
    const prices = await Promise.all(this.priceIds.map((id) => this.stripe.getPrice(id)));
    const plans: PremiumPlanDto[] = [];
    for (const price of prices) {
      const plan = toPlan(price);
      if (plan) plans.push(plan);
      else this.log.warn({ priceId: price.id }, 'A price in STRIPE_PRICES is not an active recurring price, so it is not offered');
    }
    this.cached = { at: Date.now(), plans };
    return plans;
  }

  clear(): void {
    this.cached = null;
  }
}

function periodEnd(sub: StripeSubscription): Date | null {
  const ends = sub.items.data.map((i) => i.current_period_end).filter((n): n is number => typeof n === 'number');
  const end = ends.length ? Math.max(...ends) : sub.current_period_end;
  return typeof end === 'number' ? new Date(end * 1000) : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Stores a subscription as Stripe has it now. Whose it is comes from our own metadata on the
 * subscription, or else from the customer we created it for. Returns the user, or null when the
 * subscription isn't one of ours (or the account has since been deleted).
 */
export async function saveSubscription(db: Queryable, sub: StripeSubscription): Promise<string | null> {
  const customer = idOf(sub.customer);
  let userId: string | null = null;
  const fromMetadata = sub.metadata?.user_id;
  if (fromMetadata && UUID.test(fromMetadata)) {
    const { rows } = await db.query<{ id: string }>(`select id from users where id = $1`, [fromMetadata]);
    userId = rows[0]?.id ?? null;
  }
  if (!userId && customer) {
    const { rows } = await db.query<{ user_id: string }>(`select user_id from billing_customers where stripe_customer_id = $1`, [
      customer,
    ]);
    userId = rows[0]?.user_id ?? null;
  }
  if (!userId) return null;
  if (customer) {
    await db.query(
      `insert into billing_customers (user_id, stripe_customer_id) values ($1, $2) on conflict do nothing`,
      [userId, customer],
    );
  }
  await db.query(
    `insert into subscriptions (user_id, store, store_subscription_ref, price_ref, status, current_period_end,
                                cancel_at_period_end, cancel_at, ended_at)
     values ($1, 'stripe', $2, $3, $4, $5, $6, $7, $8)
     on conflict (store, store_subscription_ref) do update
       set price_ref = excluded.price_ref, status = excluded.status, current_period_end = excluded.current_period_end,
           cancel_at_period_end = excluded.cancel_at_period_end, cancel_at = excluded.cancel_at,
           ended_at = excluded.ended_at, updated_at = now()
     where subscriptions.user_id = excluded.user_id`,
    [
      userId,
      sub.id,
      sub.items.data[0]?.price.id ?? 'unknown',
      sub.status,
      periodEnd(sub),
      sub.cancel_at_period_end,
      sub.cancel_at ? new Date(sub.cancel_at * 1000) : null,
      sub.ended_at ? new Date(sub.ended_at * 1000) : null,
    ],
  );
  return userId;
}

/**
 * Cancels every subscription Stripe could still charge, before the account is deleted. Throws if
 * any can't be cancelled, so nobody is left paying for an account that no longer exists.
 */
export async function cancelLiveSubscriptions(db: Queryable, stripe: StripeClient | null, userId: string): Promise<number> {
  const { rows } = await db.query<{ ref: string }>(
    `select store_subscription_ref as ref from subscriptions where user_id = $1 and store = 'stripe' and status = any($2::text[])`,
    [userId, LIVE_STATUSES],
  );
  if (rows.length && !stripe) throw new StripeError(0, 'not_configured', 'Payments are not set up on this server');
  for (const { ref } of rows) {
    let sub: StripeSubscription;
    try {
      sub = await stripe!.cancelSubscription(ref);
    } catch (err) {
      // Stripe refused (not a network or server problem): perhaps it was already cancelled there and
      // that news hasn't reached us. Ask Stripe what it has now.
      if (!(err instanceof StripeError) || (err.status !== 400 && err.status !== 404)) throw err;
      try {
        sub = await stripe!.getSubscription(ref);
      } catch (again) {
        if (again instanceof StripeError && again.status === 404) {
          await db.query(
            `update subscriptions set status = 'canceled', updated_at = now() where store = 'stripe' and store_subscription_ref = $1`,
            [ref],
          );
          continue;
        }
        throw again;
      }
      if ((LIVE_STATUSES as readonly string[]).includes(sub.status)) throw err;
    }
    await saveSubscription(db, sub);
  }
  return rows.length;
}
