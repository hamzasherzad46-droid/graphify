import type { FastifyInstance } from 'fastify';
import {
  PremiumCheckoutInput,
  PremiumCheckoutSyncInput,
  PremiumGrantInput,
  PREMIUM_TIER_NAMES,
  PREMIUM_TIERS,
  type AdminPremiumDto,
  type PremiumCheckoutSyncDto,
  type PremiumPlanDto,
  type PremiumRedirectDto,
  type PremiumStateDto,
  type PremiumTier,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { handleIdentityEvent } from '../age/stripe-identity';
import type { Queryable } from '../db';
import { HttpError, notFound } from '../errors';
import { parse } from '../lib/validate';
import { audit } from '../audit';
import { authOf, type Guards } from '../auth/guards';
import {
  LIVE_STATUSES,
  PlanCatalogue,
  PREMIUM_TERMS,
  premiumTiers,
  premiumStatus,
  saveSubscription,
} from './service';
import { idOf, StripeError, stripeFromConfig, verifyStripeSignature, type StripeClient } from './stripe';

export const STRIPE_WEBHOOK_PATH = '/v1/webhooks/stripe';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const INTERVAL_DAYS = { day: 1, week: 7, month: 30, year: 365 } as const;

function providerError(err: unknown): never {
  if (err instanceof StripeError) {
    throw new HttpError(502, 'payment_provider_error', 'The payment provider didn’t answer properly. Nothing was charged. Try again in a minute.');
  }
  throw err;
}

export async function adminPremium(db: Queryable, userId: string): Promise<AdminPremiumDto> {
  const grants = await db.query<{
    id: string;
    reason: string;
    expires_at: Date;
    revoked_at: Date | null;
    created_at: Date;
    granted_by: string | null;
    tier: PremiumTier;
  }>(
    `select g.id, g.tier, g.reason, g.expires_at, g.revoked_at, g.created_at, coalesce(p.display_name, u.email) as granted_by
       from premium_grants g
       left join users u on u.id = g.granted_by
       left join profiles p on p.user_id = g.granted_by
      where g.user_id = $1 order by g.created_at desc limit 50`,
    [userId],
  );
  const subs = await db.query<{
    store: 'stripe' | 'app_store' | 'play_store';
    tier: PremiumTier;
    status: string;
    current_period_end: Date | null;
    cancel_at_period_end: boolean;
    updated_at: Date;
  }>(
    `select store, tier, status, current_period_end, cancel_at_period_end, updated_at
       from subscriptions where user_id = $1 order by updated_at desc limit 20`,
    [userId],
  );
  return {
    status: await premiumStatus(db, userId),
    grants: grants.rows.map((g) => ({
      id: g.id,
      tier: g.tier,
      reason: g.reason,
      expiresAt: g.expires_at.toISOString(),
      revokedAt: g.revoked_at?.toISOString() ?? null,
      createdAt: g.created_at.toISOString(),
      grantedBy: g.granted_by,
    })),
    subscriptions: subs.rows.map((s) => ({
      store: s.store,
      tier: s.tier,
      status: s.status,
      currentPeriodEnd: s.current_period_end?.toISOString() ?? null,
      cancelAtPeriodEnd: s.cancel_at_period_end,
      updatedAt: s.updated_at.toISOString(),
    })),
  };
}

/** For the data export: what we hold about the person's Premium. */
export async function exportPremium(db: Queryable, userId: string) {
  const q = async (sql: string) => (await db.query(sql, [userId])).rows;
  return {
    status: await premiumStatus(db, userId),
    stripeCustomerId: ((await q(`select stripe_customer_id from billing_customers where user_id = $1`))[0]?.stripe_customer_id ??
      null) as string | null,
    subscriptions: await q(
      `select store, store_subscription_ref, price_ref, tier, status, current_period_end, cancel_at_period_end, cancel_at, ended_at,
              created_at, updated_at
         from subscriptions where user_id = $1 order by created_at`,
    ),
    givenByTheTeam: await q(
      `select tier, reason, expires_at, revoked_at, created_at from premium_grants where user_id = $1 order by created_at`,
    ),
    note: 'Card details are held by Stripe, our payment provider, never by UNDO. Stripe keeps payment records as the law requires.',
  };
}

export function registerPremiumRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;
  const settings = config.premium.stripe;
  const stripe: StripeClient | null = stripeFromConfig(config);
  const catalogue = stripe && settings ? new PlanCatalogue(stripe, settings.prices, app.log) : null;
  const returnUrl = `${config.publicApiUrl}/premium`;

  function requireStripe(): StripeClient {
    if (!stripe) throw new HttpError(404, 'premium_unavailable', 'UNDO+ and UNDUX aren’t on sale here yet.');
    return stripe;
  }

  app.get('/v1/premium', { preHandler: guards.auth }, async (req): Promise<PremiumStateDto> => {
    const auth = authOf(req);
    const status = await premiumStatus(pool, auth.userId);
    let plans: PremiumStateDto['plans'] = [];
    let unavailableReason: string | null = null;
    if (catalogue) {
      const loaded = await catalogue.plans();
      if (loaded === null) unavailableReason = 'Plans couldn’t be loaded from the payment provider just now. Try again in a few minutes.';
      else if (!loaded.length) unavailableReason = 'No UNDO+ or UNDUX plans are on sale right now.';
      else {
        // UNDO+ first, then UNDUX; shortest first within each.
        const rank = (t: PremiumTier) => PREMIUM_TIERS.indexOf(t);
        const days = (p: PremiumPlanDto) => INTERVAL_DAYS[p.interval] * p.intervalCount;
        plans = [...loaded].sort((a, b) => rank(a.tier) - rank(b.tier) || days(a) - days(b));
      }
    }
    return {
      available: plans.length > 0,
      unavailableReason,
      status,
      plans,
      tiers: premiumTiers(config),
      terms: PREMIUM_TERMS,
    };
  });

  // Only people who can use UNDO (age-checked, set up) can buy Premium.
  app.post('/v1/premium/checkout', { preHandler: guards.onboarded }, async (req): Promise<PremiumRedirectDto> => {
    const auth = authOf(req);
    const client = requireStripe();
    await limiter.hit('premium-checkout', auth.userId, 20, 3600);
    const { priceId } = parse(PremiumCheckoutInput, req.body);
    const plans = await catalogue!.plans();
    if (plans === null) {
      throw new HttpError(503, 'premium_unavailable', 'Plans couldn’t be loaded from the payment provider just now. Try again in a few minutes.');
    }
    if (!plans.some((p) => p.priceId === priceId)) throw new HttpError(400, 'unknown_plan', 'That plan isn’t on sale any more. Reload and choose again.');

    const live = await pool.query<{ tier: PremiumTier }>(
      `select tier from subscriptions where user_id = $1 and status = any($2::text[]) and (ended_at is null or ended_at > now()) limit 1`,
      [auth.userId, LIVE_STATUSES],
    );
    if (live.rows[0]) {
      throw new HttpError(
        409,
        'already_subscribed',
        `You already have an ${PREMIUM_TIER_NAMES[live.rows[0].tier]} subscription. Use “Manage subscription” to switch between UNDO+ and UNDUX, or to cancel.`,
      );
    }
    const customer = await pool.query<{ id: string }>(`select stripe_customer_id as id from billing_customers where user_id = $1`, [
      auth.userId,
    ]);
    const session = await client
      .createCheckoutSession({
        priceId,
        userId: auth.userId,
        customer: customer.rows[0]?.id ?? null,
        // Stripe fills in {CHECKOUT_SESSION_ID} itself.
        successUrl: `${returnUrl}?checkout=done&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${returnUrl}?checkout=cancelled`,
      })
      .catch(providerError);
    if (!session.url) providerError(new StripeError(502, null, 'No checkout address'));
    await audit(pool, {
      actorKind: 'user',
      actorId: auth.userId,
      action: 'premium.checkout_started',
      targetKind: 'user',
      targetId: auth.userId,
      metadata: { priceId },
    });
    return { url: session.url };
  });

  // Back from Checkout: ask Stripe directly rather than wait for its notification to arrive.
  app.post('/v1/premium/checkout/sync', { preHandler: guards.auth }, async (req): Promise<PremiumCheckoutSyncDto> => {
    const auth = authOf(req);
    const client = requireStripe();
    await limiter.hit('premium-sync', auth.userId, 60, 3600);
    const { sessionId } = parse(PremiumCheckoutSyncInput, req.body);
    const session = await client.getCheckoutSession(sessionId).catch((err: unknown) => {
      if (err instanceof StripeError && err.status === 404) throw notFound('Checkout not found.');
      return providerError(err);
    });
    // Someone else's checkout is "not found", so ids can't be probed.
    if (session.client_reference_id !== auth.userId) throw notFound('Checkout not found.');
    const subscriptionId = idOf(session.subscription);
    if (session.status === 'complete' && subscriptionId) {
      const sub = await client.getSubscription(subscriptionId).catch(providerError);
      await saveSubscription(pool, sub);
    }
    const checkout = session.status === 'open' || session.status === 'complete' || session.status === 'expired' ? session.status : null;
    return { checkout, status: await premiumStatus(pool, auth.userId) };
  });

  // Stripe's billing page: change plan, update the card, see invoices, cancel. Open to suspended
  // accounts too, so nobody is ever stuck paying for something they can't stop.
  app.post('/v1/premium/portal', { preHandler: guards.auth }, async (req): Promise<PremiumRedirectDto> => {
    const auth = authOf(req);
    const client = requireStripe();
    await limiter.hit('premium-portal', auth.userId, 30, 3600);
    const { rows } = await pool.query<{ id: string }>(`select stripe_customer_id as id from billing_customers where user_id = $1`, [
      auth.userId,
    ]);
    if (!rows[0]) throw new HttpError(404, 'no_billing', 'There’s no UNDO+ or UNDUX purchase to manage on this account.');
    const portal = await client.createPortalSession(rows[0].id, returnUrl, settings!.portalConfiguration).catch(providerError);
    return { url: portal.url };
  });

  // Notifications from Stripe. Checked against the signing secret; the raw body is needed for that.
  app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 1024 * 1024 }, (_req, body, done) => done(null, body));

    scope.post(STRIPE_WEBHOOK_PATH, async (req) => {
      if (!settings || !stripe) throw notFound('Not found.');
      const header = req.headers['stripe-signature'];
      const raw = req.body;
      if (typeof header !== 'string' || !Buffer.isBuffer(raw) || !verifyStripeSignature(raw, header, settings.webhookSecret)) {
        throw new HttpError(400, 'bad_signature', 'The signature on this notification could not be checked.');
      }
      let event: { id?: unknown; type?: unknown; data?: { object?: Record<string, unknown> } };
      try {
        event = JSON.parse(raw.toString('utf8'));
      } catch {
        throw new HttpError(400, 'bad_payload', 'Not JSON.');
      }
      if (typeof event.id !== 'string' || typeof event.type !== 'string' || !event.data?.object) {
        throw new HttpError(400, 'bad_payload', 'Not a Stripe event.');
      }
      const seen = await pool.query(`select 1 from webhook_events where provider = 'stripe' and event_id = $1`, [event.id]);
      if (seen.rowCount) return { received: true };

      const object = event.data.object;
      if (event.type === 'checkout.session.completed' && object.mode === 'subscription') {
        const userId = typeof object.client_reference_id === 'string' && UUID.test(object.client_reference_id) ? object.client_reference_id : null;
        const customer = idOf(object.customer as string | { id: string } | null);
        if (userId && customer) {
          await pool.query(
            `insert into billing_customers (user_id, stripe_customer_id)
             select id, $2 from users where id = $1
             on conflict do nothing`,
            [userId, customer],
          );
        }
        const subscriptionId = idOf(object.subscription as string | { id: string } | null);
        if (subscriptionId) await saveSubscription(pool, await stripe.getSubscription(subscriptionId));
      } else if (event.type.startsWith('customer.subscription.') && typeof object.id === 'string') {
        // Events can arrive late or out of order, so store what Stripe has now, not what the event says.
        let sub;
        try {
          sub = await stripe.getSubscription(object.id);
        } catch (err) {
          if (!(err instanceof StripeError && err.status === 404)) throw err;
          sub = null;
        }
        if (sub) await saveSubscription(pool, sub);
        else if (event.type === 'customer.subscription.deleted') {
          await pool.query(
            `update subscriptions set status = 'canceled', ended_at = coalesce(ended_at, now()), updated_at = now()
              where store = 'stripe' and store_subscription_ref = $1`,
            [object.id],
          );
        }
      }
      if (event.type.startsWith('identity.verification_session.') && typeof object.id === 'string') {
        // Age checks (Stripe Identity), when they run on the same Stripe account.
        await handleIdentityEvent(deps, object.id, req.log);
      }
      // Anything else isn't needed; it's still recorded so a repeat is recognised.
      await pool.query(`insert into webhook_events (provider, event_id, type) values ('stripe', $1, $2) on conflict do nothing`, [
        event.id,
        event.type,
      ]);
      return { received: true };
    });
  });

  // Admins can give Premium for a while (for example to test it, or to make up for a problem).
  app.post<{ Params: { id: string } }>('/v1/admin/users/:id/premium-grants', { preHandler: guards.admin }, async (req) => {
    const auth = authOf(req);
    if (!UUID.test(req.params.id)) throw notFound('Account not found.');
    if (req.params.id === auth.userId) throw new HttpError(403, 'conflict_of_interest', 'You can’t give UNDO+ or UNDUX to your own account.');
    const { tier, days, reason } = parse(PremiumGrantInput, req.body);
    const { rows } = await pool.query<{ id: string }>(
      `insert into premium_grants (user_id, granted_by, reason, expires_at, tier)
       select u.id, $2, $3, now() + make_interval(days => $4), $5 from users u where u.id = $1 and u.status <> 'banned'
       returning id`,
      [req.params.id, auth.userId, reason, days, tier],
    );
    if (!rows[0]) throw notFound('Account not found, or it is banned.');
    await audit(pool, {
      actorKind: 'staff',
      actorId: auth.userId,
      action: 'premium.granted',
      targetKind: 'user',
      targetId: req.params.id,
      metadata: { grantId: rows[0].id, tier, days, reason },
    });
    return adminPremium(pool, req.params.id);
  });

  app.post<{ Params: { id: string } }>('/v1/admin/premium-grants/:id/revoke', { preHandler: guards.admin }, async (req) => {
    const auth = authOf(req);
    if (!UUID.test(req.params.id)) throw notFound('Not found.');
    const { rows } = await pool.query<{ user_id: string }>(
      `update premium_grants set revoked_at = now(), revoked_by = $2
        where id = $1 and revoked_at is null returning user_id`,
      [req.params.id, auth.userId],
    );
    if (!rows[0]) throw notFound('That grant doesn’t exist or was already removed.');
    await audit(pool, {
      actorKind: 'staff',
      actorId: auth.userId,
      action: 'premium.grant_revoked',
      targetKind: 'user',
      targetId: rows[0].user_id,
      metadata: { grantId: req.params.id },
    });
    return adminPremium(pool, rows[0].user_id);
  });
}
