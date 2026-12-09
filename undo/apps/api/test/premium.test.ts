import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  AdminPremiumDto,
  AdminUserDetailDto,
  ApiErrorBody,
  CapabilitiesDto,
  PremiumCheckoutSyncDto,
  PremiumRedirectDto,
  PremiumStateDto,
  WheelSpinResultDto,
  WheelStateDto,
} from '@undo/shared';
import { formEncode, signStripePayload, STRIPE_API_VERSION, verifyStripeSignature } from '../src/premium/stripe';
import { tierOfProduct, toPlan } from '../src/premium/service';
import { auth, createPerson, createTestContext, json, register, swipe, type Person, type PersonOptions, type TestContext } from './helpers';
import { FakeStripe } from './fake-stripe';

const WEBHOOK_SECRET = 'whsec_testsecret123';

let place = 0;
function town(): PersonOptions {
  place += 1;
  return { city: `Premiumford ${place}`, location: { lat: -40 + place * 4, lng: 100 } };
}
const woman = (o: PersonOptions = {}) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...town(), ...o });
const man = (o: PersonOptions = {}) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

async function makeAdmin(t: TestContext): Promise<Person> {
  const p = await createPerson(t, woman({ name: 'Admin' }));
  await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'admin')`, [p.userId]);
  return p;
}

const get = (t: TestContext, p: Person, url: string) => t.app.inject({ method: 'GET', url, headers: auth(p.token) });
const post = (t: TestContext, p: Person, url: string, payload: object = {}) =>
  t.app.inject({ method: 'POST', url, headers: auth(p.token), payload });

async function premium(t: TestContext, p: Person): Promise<PremiumStateDto> {
  const res = await get(t, p, '/v1/premium');
  expect(res.statusCode).toBe(200);
  return json<PremiumStateDto>(res);
}

describe('Stripe signatures and requests', () => {
  const body = Buffer.from('{"id":"evt_1","type":"customer.subscription.updated"}');
  const now = Math.floor(Date.now() / 1000);

  it('accepts a signature made with the endpoint secret', () => {
    expect(verifyStripeSignature(body, signStripePayload(body.toString(), WEBHOOK_SECRET, now), WEBHOOK_SECRET, now)).toBe(true);
  });

  it('refuses a wrong secret, a changed body, an old timestamp and a malformed header', () => {
    const header = signStripePayload(body.toString(), WEBHOOK_SECRET, now);
    expect(verifyStripeSignature(body, header, 'whsec_other', now)).toBe(false);
    expect(verifyStripeSignature(Buffer.from(body.toString().replace('evt_1', 'evt_2')), header, WEBHOOK_SECRET, now)).toBe(false);
    expect(verifyStripeSignature(body, header, WEBHOOK_SECRET, now + 301)).toBe(false);
    expect(verifyStripeSignature(body, 'nonsense', WEBHOOK_SECRET, now)).toBe(false);
    expect(verifyStripeSignature(body, `t=${now}`, WEBHOOK_SECRET, now)).toBe(false);
    expect(verifyStripeSignature(body, `t=${now},v1=zz`, WEBHOOK_SECRET, now)).toBe(false);
  });

  it('accepts any of several v1 signatures (Stripe sends two while a secret is being rolled)', () => {
    const good = signStripePayload(body.toString(), WEBHOOK_SECRET, now).split(',v1=')[1];
    expect(verifyStripeSignature(body, `t=${now},v1=${'0'.repeat(64)},v1=${good}`, WEBHOOK_SECRET, now)).toBe(true);
  });

  it('encodes nested parameters the way Stripe reads them', () => {
    expect(
      decodeURIComponent(formEncode({ mode: 'subscription', line_items: [{ price: 'price_1', quantity: 1 }], metadata: { user_id: 'u' }, skip: undefined })),
    ).toBe('mode=subscription&line_items[0][price]=price_1&line_items[0][quantity]=1&metadata[user_id]=u');
  });
});

describe('plans', () => {
  const base = {
    id: 'price_x',
    active: true,
    currency: 'gbp',
    unit_amount: 1999,
    type: 'recurring' as const,
    recurring: { interval: 'month' as const, interval_count: 1, usage_type: 'licensed' },
    tax_behavior: 'inclusive' as const,
    nickname: null,
    product: { id: 'prod_1', name: 'UNDO Premium', active: true },
  };

  it('shows the exact amount Stripe charges, formatted for its currency', () => {
    expect(toPlan(base)).toMatchObject({ amountMinor: 1999, currency: 'GBP', priceLabel: '£19.99', taxIncluded: true, name: 'UNDO Premium' });
    expect(toPlan({ ...base, currency: 'jpy', unit_amount: 2500 })?.priceLabel).toBe('JP¥2,500');
    expect(toPlan({ ...base, tax_behavior: 'exclusive' })?.taxIncluded).toBe(false);
    expect(toPlan({ ...base, tax_behavior: 'unspecified' })?.taxIncluded).toBe(false);
  });

  it('never offers prices that are inactive, one-off, metered, without an amount or for an inactive product', () => {
    expect(toPlan({ ...base, active: false })).toBeNull();
    expect(toPlan({ ...base, type: 'one_time', recurring: null })).toBeNull();
    expect(toPlan({ ...base, recurring: { ...base.recurring, usage_type: 'metered' } })).toBeNull();
    expect(toPlan({ ...base, unit_amount: null })).toBeNull();
    expect(toPlan({ ...base, product: { ...base.product, active: false } })).toBeNull();
    expect(toPlan({ ...base, product: 'prod_1' })).toBeNull();
  });

  it('reads the tier from the product’s undo_tier label, and never sells a label it doesn’t know', () => {
    expect(toPlan(base)?.tier).toBe('plus');
    expect(toPlan({ ...base, product: { ...base.product, metadata: { undo_tier: 'undux' } } })?.tier).toBe('undux');
    expect(tierOfProduct({ id: 'p', name: 'x', metadata: { undo_tier: ' UNDUX ' } })).toBe('undux');
    expect(tierOfProduct({ id: 'p', name: 'x', metadata: { undo_tier: 'plus' } })).toBe('plus');
    expect(tierOfProduct({ id: 'p', name: 'x', metadata: { app: 'undo' } })).toBe('plus');
    expect(tierOfProduct({ id: 'p', name: 'x', metadata: { undo_tier: 'gold' } })).toBeNull();
    expect(toPlan({ ...base, product: { ...base.product, metadata: { undo_tier: 'undx' } } })).toBeNull();
  });
});

describe('without payments set up', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext();
  });
  afterAll(async () => {
    await t.close();
  });

  it('is not on sale, and says only what it would really change', async () => {
    const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
    expect(caps.features.premium).toBe(false);
    const p = await createPerson(t, woman());
    const s = await premium(t, p);
    expect(s).toMatchObject({ available: false, unavailableReason: null, plans: [], status: { active: false, source: null, tier: null } });
    expect(s.tiers.map((x) => [x.tier, x.name, x.benefits.map((b) => b.id)])).toEqual([
      ['plus', 'UNDO+', ['extra_spins']],
      ['undux', 'UNDUX', ['see_likes', 'undo_pass', 'unlimited_spins']],
    ]);
    expect(s.tiers[0]!.benefits[0]!.title).toBe('6 wheel spins a day');
    expect(s.tiers[1]!.benefits[2]!.title).toBe('Unlimited wheel spins');
    expect(s.tiers[1]!.benefits[2]!.detail).toMatch(/instead of 3 a day \(6 with UNDO\+\).*at most 60 times an hour/);
    expect(s.terms.join(' ')).toMatch(/never buy matches/);

    const checkout = await post(t, p, '/v1/premium/checkout', { priceId: 'price_abc' });
    expect(checkout.statusCode).toBe(404);
    expect(json<ApiErrorBody>(checkout).error.code).toBe('premium_unavailable');
    expect((await post(t, p, '/v1/premium/portal')).statusCode).toBe(404);
    const hook = await t.app.inject({ method: 'POST', url: '/v1/webhooks/stripe', payload: '{}', headers: { 'content-type': 'application/json' } });
    expect(hook.statusCode).toBe(404);
  });

  it('needs a signed-in account', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/v1/premium' })).statusCode).toBe(401);
  });

  it('can be given by an admin, which raises the wheel allowance until it is removed', async () => {
    const admin = await makeAdmin(t);
    const viewer = await createPerson(t, woman());
    const moderator = await createPerson(t, woman({ name: 'Mod' }));
    await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [moderator.userId]);

    // Moderators can't, and a reason is needed.
    expect((await post(t, moderator, `/v1/admin/users/${viewer.userId}/premium-grants`, { days: 7, reason: 'Testing' })).statusCode).toBe(403);
    expect((await post(t, viewer, `/v1/admin/users/${viewer.userId}/premium-grants`, { days: 7, reason: 'Testing' })).statusCode).toBe(403);
    expect((await post(t, admin, `/v1/admin/users/${viewer.userId}/premium-grants`, { days: 7, reason: '' })).statusCode).toBe(400);
    expect((await post(t, admin, `/v1/admin/users/${viewer.userId}/premium-grants`, { days: 0, reason: 'Testing' })).statusCode).toBe(400);
    expect((await post(t, admin, `/v1/admin/users/00000000-0000-4000-8000-000000000000/premium-grants`, { days: 7, reason: 'Testing' })).statusCode).toBe(404);
    expect((await post(t, admin, `/v1/admin/users/${admin.userId}/premium-grants`, { days: 7, reason: 'For me' })).statusCode).toBe(403);

    const granted = await post(t, admin, `/v1/admin/users/${viewer.userId}/premium-grants`, { days: 7, reason: 'Testing Premium' });
    expect(granted.statusCode).toBe(200);
    const g = json<AdminPremiumDto>(granted);
    expect(g.status).toMatchObject({ active: true, tier: 'plus', source: 'staff_grant', renews: false, manageable: false });
    expect(g.grants[0]).toMatchObject({ tier: 'plus', reason: 'Testing Premium', revokedAt: null, grantedBy: 'Admin' });
    const days = (new Date(g.status.until!).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);

    const s = await premium(t, viewer);
    expect(s.status).toMatchObject({ active: true, source: 'staff_grant' });

    // The wheel: 6 a day instead of 3, and spins past 3 are recorded as the Premium extra.
    const wheel = json<WheelStateDto>(await get(t, viewer, '/v1/wheel'));
    expect(wheel.allowance).toMatchObject({ daily: 6, used: 0, left: 6, premium: true, tier: 'plus', freeDaily: 3 });
    const detail = json<AdminUserDetailDto>(await get(t, admin, `/v1/admin/users/${viewer.userId}`));
    expect(detail.premium.status.source).toBe('staff_grant');

    const revoked = await post(t, admin, `/v1/admin/premium-grants/${g.grants[0]!.id}/revoke`);
    expect(revoked.statusCode).toBe(200);
    expect(json<AdminPremiumDto>(revoked).status.active).toBe(false);
    expect((await post(t, admin, `/v1/admin/premium-grants/${g.grants[0]!.id}/revoke`)).statusCode).toBe(404);
    expect((await premium(t, viewer)).status.active).toBe(false);
    expect(json<WheelStateDto>(await get(t, viewer, '/v1/wheel')).allowance).toMatchObject({ daily: 3, premium: false, tier: null });

    const { rows } = await t.pool.query<{ action: string }>(
      `select action from audit_log where target_id = $1 and action like 'premium.%' order by created_at`,
      [viewer.userId],
    );
    expect(rows.map((r) => r.action)).toEqual(['premium.granted', 'premium.grant_revoked']);
  });

  it('counts every spin today, and records spins past the free number as Premium', async () => {
    const admin = await makeAdmin(t);
    const c = town();
    const viewer = await createPerson(t, woman(c));
    for (const name of ['Arlo', 'Bram', 'Cass', 'Dev']) await createPerson(t, man({ ...c, name }));
    for (let i = 0; i < 3; i++) {
      const r = await post(t, viewer, '/v1/wheel/spins', { mode: 'random' });
      expect(r.statusCode).toBe(200);
      const spun = json<WheelSpinResultDto>(r);
      expect((await swipe(t, viewer, { userId: spun.spin!.person.userId } as Person, 'pass')).statusCode).toBe(200);
    }
    expect(json<ApiErrorBody>(await post(t, viewer, '/v1/wheel/spins', { mode: 'random' })).error.code).toBe('no_spins_left');

    await post(t, admin, `/v1/admin/users/${viewer.userId}/premium-grants`, { days: 1, reason: 'Spin test' });
    const r = await post(t, viewer, '/v1/wheel/spins', { mode: 'random' });
    expect(r.statusCode).toBe(200);
    expect(json<WheelSpinResultDto>(r).allowance).toMatchObject({ daily: 6, used: 4, left: 2, premium: true });
    const { rows } = await t.pool.query<{ allowance_source: string }>(
      `select allowance_source from wheel_spins where user_id = $1 order by created_at`,
      [viewer.userId],
    );
    expect(rows.map((x) => x.allowance_source)).toEqual(['daily_free', 'daily_free', 'daily_free', 'premium']);
  });

  it('widens the discovery range by two bands, only while the range is switched on', async () => {
    const admin = await makeAdmin(t);
    const c = town();
    const viewer = await createPerson(t, woman(c));
    const people: Record<number, Person> = {};
    for (const band of [3, 4, 5, 6]) people[band] = await createPerson(t, man({ ...c, name: `Band ${'ABCDEFG'[band]}` }));
    const setBand = (p: Person, band: number) =>
      t.pool.query(
        `insert into discovery_stats (user_id, impressions, likes, expected_likes, score, band) values ($1, 30, 10, 10, 1, $2)
         on conflict (user_id) do update set band = excluded.band`,
        [p.userId, band],
      );
    await setBand(viewer, 3);
    for (const [band, p] of Object.entries(people)) await setBand(p, Number(band));
    await t.pool.query(`update profiles set created_at = now() - interval '30 days' where user_id = any($1::uuid[])`, [
      [viewer, ...Object.values(people)].map((p) => p.userId),
    ]);
    const seen = async () =>
      new Set(json<{ cards: Array<{ userId: string }> }>(await get(t, viewer, '/v1/discovery?mode=random')).cards.map((x) => x.userId));

    t.deps.config.discoveryRange.enabled = true;
    try {
      const free = await seen();
      expect(free.has(people[3]!.userId)).toBe(true);
      expect(free.has(people[5]!.userId)).toBe(false);
      expect(free.has(people[6]!.userId)).toBe(false);
      expect((await premium(t, viewer)).tiers.map((x) => x.benefits.map((b) => b.id))).toEqual([
        ['extra_spins', 'wider_range'],
        ['see_likes', 'undo_pass', 'unlimited_spins', 'full_range'],
      ]);

      await post(t, admin, `/v1/admin/users/${viewer.userId}/premium-grants`, { days: 1, reason: 'Range test' });
      const wide = await seen();
      expect(wide).toEqual(new Set([people[3]!.userId, people[4]!.userId, people[5]!.userId]));

      // UNDUX: every band.
      await post(t, admin, `/v1/admin/users/${viewer.userId}/premium-grants`, { tier: 'undux', days: 1, reason: 'Range test' });
      expect(await seen()).toEqual(new Set(Object.values(people).map((p) => p.userId)));
    } finally {
      t.deps.config.discoveryRange.enabled = false;
    }
  });

  it('UNDUX given by an admin: no daily spin limit, and it outranks UNDO+ given at the same time', async () => {
    const admin = await makeAdmin(t);
    const c = town();
    const viewer = await createPerson(t, woman(c));
    for (const name of ['Ezra', 'Finn']) await createPerson(t, man({ ...c, name }));
    expect((await post(t, admin, `/v1/admin/users/${viewer.userId}/premium-grants`, { tier: 'gold', days: 7, reason: 'Testing' })).statusCode).toBe(400);

    await post(t, admin, `/v1/admin/users/${viewer.userId}/premium-grants`, { days: 30, reason: 'UNDO+ for a month' });
    const g = json<AdminPremiumDto>(
      await post(t, admin, `/v1/admin/users/${viewer.userId}/premium-grants`, { tier: 'undux', days: 7, reason: 'UNDUX for a week' }),
    );
    // UNDUX wins although the UNDO+ time lasts longer.
    expect(g.status).toMatchObject({ active: true, tier: 'undux', source: 'staff_grant' });
    expect((new Date(g.status.until!).getTime() - Date.now()) / 86_400_000).toBeLessThan(7.01);
    expect(g.grants.map((x) => x.tier)).toEqual(['undux', 'plus']);

    // Far past every daily number: 20 spins already today.
    await t.pool.query(
      `insert into wheel_spins (user_id, mode, segments, result_index) select $1, 'random', '[]', 0 from generate_series(1, 20)`,
      [viewer.userId],
    );
    expect(json<WheelStateDto>(await get(t, viewer, '/v1/wheel')).allowance).toMatchObject({
      daily: null,
      used: 20,
      left: null,
      premium: true,
      tier: 'undux',
      freeDaily: 3,
      perHour: 60,
    });
    const r = await post(t, viewer, '/v1/wheel/spins', { mode: 'random' });
    expect(r.statusCode).toBe(200);
    expect(json<WheelSpinResultDto>(r).allowance).toMatchObject({ daily: null, used: 21, left: null });

    // When the UNDUX time is removed, the UNDO+ time is still there, and its daily number applies again.
    await post(t, admin, `/v1/admin/premium-grants/${g.grants[0]!.id}/revoke`);
    expect((await premium(t, viewer)).status).toMatchObject({ active: true, tier: 'plus' });
    expect(json<ApiErrorBody>(await post(t, viewer, '/v1/wheel/spins', { mode: 'random' })).error.code).toBe('no_spins_left');

    const { rows } = await t.pool.query<{ metadata: { tier: string } }>(
      `select metadata from audit_log where target_id = $1 and action = 'premium.granted' order by created_at`,
      [viewer.userId],
    );
    expect(rows.map((x) => x.metadata.tier)).toEqual(['plus', 'undux']);
  });
});

describe('buying on the web with Stripe', () => {
  let t: TestContext;
  const stripe = new FakeStripe();
  beforeAll(async () => {
    await stripe.start();
    stripe.addPrice('price_month');
    stripe.addPrice('price_quarter', { unit_amount: 4999, recurring: { interval: 'month', interval_count: 3, usage_type: 'licensed' } });
    stripe.addPrice('price_old', { active: false });
    stripe.addPrice('price_undux', { unit_amount: 2999, productName: 'UNDUX', productTier: 'undux' });
    stripe.addPrice('price_gold', { productName: 'Gold', productTier: 'gold' });
    t = await createTestContext({
      premium: {
        stripe: {
          secretKey: 'sk_test_fake123',
          webhookSecret: WEBHOOK_SECRET,
          prices: ['price_undux', 'price_quarter', 'price_month', 'price_old', 'price_gold'],
          portalConfiguration: 'bpc_test123',
          apiBase: stripe.url,
          testMode: true,
        },
      },
    });
  });
  afterAll(async () => {
    await t.close();
    await stripe.stop();
  });

  function webhook(event: object, o: { secret?: string; timestamp?: number } = {}) {
    const payload = JSON.stringify(event);
    return t.app.inject({
      method: 'POST',
      url: '/v1/webhooks/stripe',
      payload,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'stripe-signature': signStripePayload(payload, o.secret ?? WEBHOOK_SECRET, o.timestamp),
      },
    });
  }

  async function buy(p: Person, priceId = 'price_month') {
    const res = await post(t, p, '/v1/premium/checkout', { priceId });
    expect(res.statusCode).toBe(200);
    const url = json<PremiumRedirectDto>(res).url;
    const sessionId = url.split('/').pop()!;
    return { url, sessionId, sub: stripe.completeCheckout(sessionId) };
  }

  it('offers only the valid prices from Stripe, UNDO+ then UNDUX, shortest first, with the version pinned', async () => {
    const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
    expect(caps.features.premium).toBe(true);
    const p = await createPerson(t, woman());
    const s = await premium(t, p);
    expect(s.available).toBe(true);
    expect(s.plans.map((x) => [x.priceId, x.tier, x.priceLabel, x.interval, x.intervalCount])).toEqual([
      ['price_month', 'plus', '£19.99', 'month', 1],
      ['price_quarter', 'plus', '£49.99', 'month', 3],
      ['price_undux', 'undux', '£29.99', 'month', 1],
    ]);
    const priceCall = stripe.requests.find((r) => r.path.startsWith('/v1/prices/'))!;
    expect(priceCall.headers['stripe-version']).toBe(STRIPE_API_VERSION);
    expect(priceCall.form.getAll('expand[0]')).toEqual(['product']);
  });

  it('starts Stripe Checkout with exactly the plan chosen, and never sends the email address', async () => {
    const p = await createPerson(t, woman());
    expect(json<ApiErrorBody>(await post(t, p, '/v1/premium/checkout', { priceId: 'price_old' })).error.code).toBe('unknown_plan');
    expect((await post(t, p, '/v1/premium/checkout', { priceId: 'not-a-price' })).statusCode).toBe(400);

    const res = await post(t, p, '/v1/premium/checkout', { priceId: 'price_quarter' });
    expect(res.statusCode).toBe(200);
    expect(json<PremiumRedirectDto>(res).url).toMatch(/^https:\/\/checkout\.stripe\.test\//);
    const call = stripe.requests.filter((r) => r.path === '/v1/checkout/sessions').pop()!;
    expect(call.headers['idempotency-key']).toBeTruthy();
    expect(Object.fromEntries(call.form)).toEqual({
      mode: 'subscription',
      'line_items[0][price]': 'price_quarter',
      'line_items[0][quantity]': '1',
      success_url: 'http://localhost:4000/premium?checkout=done&session_id={CHECKOUT_SESSION_ID}',
      cancel_url: 'http://localhost:4000/premium?checkout=cancelled',
      client_reference_id: p.userId,
      'metadata[user_id]': p.userId,
      'subscription_data[metadata][user_id]': p.userId,
      'managed_payments[enabled]': 'false',
    });
  });

  it('is only for people who have finished setting up', async () => {
    const { token } = await register(t);
    const res = await t.app.inject({ method: 'POST', url: '/v1/premium/checkout', headers: auth(token), payload: { priceId: 'price_month' } });
    expect(res.statusCode).toBe(403);
  });

  it('turns on when the person comes back from Checkout, without waiting for Stripe’s notification', async () => {
    const p = await createPerson(t, woman());
    const other = await createPerson(t, woman());
    const { sessionId } = await buy(p);
    // Someone else's checkout can't be read.
    expect((await post(t, other, '/v1/premium/checkout/sync', { sessionId })).statusCode).toBe(404);
    const res = await post(t, p, '/v1/premium/checkout/sync', { sessionId });
    expect(res.statusCode).toBe(200);
    const synced = json<PremiumCheckoutSyncDto>(res);
    expect(synced.checkout).toBe('complete');
    expect(synced.status).toMatchObject({ active: true, tier: 'plus', source: 'subscription', renews: true, manageable: true, problem: null });
    const days = (new Date(synced.status.until!).getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(30);
    expect(json<WheelStateDto>(await get(t, p, '/v1/wheel')).allowance.daily).toBe(6);

    // Already subscribed: no second subscription.
    const again = await post(t, p, '/v1/premium/checkout', { priceId: 'price_quarter' });
    expect(again.statusCode).toBe(409);
    expect(json<ApiErrorBody>(again).error.code).toBe('already_subscribed');
    expect(json<ApiErrorBody>(again).error.message).toMatch(/already have an UNDO\+ subscription.*Manage subscription/);
  });

  it('sells UNDUX, asks Stripe which product a subscription is for, and follows a switch made in Stripe’s billing page', async () => {
    const p = await createPerson(t, woman());
    const { sessionId, sub } = await buy(p, 'price_undux');
    const synced = json<PremiumCheckoutSyncDto>(await post(t, p, '/v1/premium/checkout/sync', { sessionId }));
    expect(synced.status).toMatchObject({ active: true, tier: 'undux', source: 'subscription', renews: true });
    const read = stripe.requests.filter((r) => r.method === 'GET' && r.path === `/v1/subscriptions/${sub.id}`).pop()!;
    expect(read.form.getAll('expand[0]')).toEqual(['items.data.price.product']);
    expect(json<WheelStateDto>(await get(t, p, '/v1/wheel')).allowance).toMatchObject({ daily: null, left: null, tier: 'undux' });
    const again = json<ApiErrorBody>(await post(t, p, '/v1/premium/checkout', { priceId: 'price_month' }));
    expect(again.error.message).toMatch(/already have an UNDUX subscription/);

    // Moved down to UNDO+ in Stripe's billing page.
    stripe.switchPrice(sub.id, 'price_month');
    await webhook({ id: `evt_down_${sub.id}`, type: 'customer.subscription.updated', data: { object: sub } });
    expect((await premium(t, p)).status).toMatchObject({ active: true, tier: 'plus' });
    expect(json<WheelStateDto>(await get(t, p, '/v1/wheel')).allowance).toMatchObject({ daily: 6, tier: 'plus' });

    // And back up.
    stripe.switchPrice(sub.id, 'price_undux');
    await webhook({ id: `evt_up_${sub.id}`, type: 'customer.subscription.updated', data: { object: sub } });
    expect((await premium(t, p)).status.tier).toBe('undux');

    // Stripe's answer to a cancellation doesn't name the product: the stored tier is kept.
    const { cancelLiveSubscriptions } = await import('../src/premium/service');
    await cancelLiveSubscriptions(t.pool, (await import('../src/premium/stripe')).stripeFromConfig(t.deps.config), p.userId);
    const { rows } = await t.pool.query<{ tier: string; status: string }>(
      `select tier, status from subscriptions where store_subscription_ref = $1`,
      [sub.id],
    );
    expect(rows[0]).toEqual({ tier: 'undux', status: 'canceled' });
  });

  it('a product label it doesn’t know is never sold', async () => {
    const p = await createPerson(t, woman());
    expect(json<ApiErrorBody>(await post(t, p, '/v1/premium/checkout', { priceId: 'price_gold' })).error.code).toBe('unknown_plan');
  });

  it('turns on from Stripe’s notification alone too', async () => {
    const p = await createPerson(t, woman());
    const { sessionId, sub } = await buy(p);
    const session = stripe.sessions.get(sessionId)!;
    const res = await webhook({
      id: `evt_${sessionId}`,
      type: 'checkout.session.completed',
      data: { object: { id: sessionId, object: 'checkout.session', mode: 'subscription', client_reference_id: p.userId, customer: session.customer, subscription: sub.id } },
    });
    expect(res.statusCode).toBe(200);
    expect((await premium(t, p)).status).toMatchObject({ active: true, source: 'subscription', manageable: true });
  });

  it('refuses notifications that are unsigned, wrongly signed or too old', async () => {
    const event = { id: 'evt_bad', type: 'customer.subscription.updated', data: { object: { id: 'sub_x' } } };
    expect((await webhook(event, { secret: 'whsec_wrong' })).statusCode).toBe(400);
    expect((await webhook(event, { timestamp: Math.floor(Date.now() / 1000) - 600 })).statusCode).toBe(400);
    const unsigned = await t.app.inject({ method: 'POST', url: '/v1/webhooks/stripe', payload: JSON.stringify(event), headers: { 'content-type': 'application/json' } });
    expect(unsigned.statusCode).toBe(400);
    const { rowCount } = await t.pool.query(`select 1 from webhook_events where event_id = 'evt_bad'`);
    expect(rowCount).toBe(0);
  });

  it('follows changes as Stripe has them now, handles each notification once, and ignores ones out of order', async () => {
    const p = await createPerson(t, woman());
    const { sub } = await buy(p);
    // Cancelled in Stripe's billing page: Premium stays until the end of the period, then stops renewing.
    sub.cancel_at_period_end = true;
    const event = { id: `evt_cancel_${sub.id}`, type: 'customer.subscription.updated', data: { object: { ...sub, cancel_at_period_end: true } } };
    expect((await webhook(event)).statusCode).toBe(200);
    expect((await premium(t, p)).status).toMatchObject({ active: true, renews: false });

    const before = stripe.count('GET', `/v1/subscriptions/${sub.id}`);
    expect((await webhook(event)).statusCode).toBe(200);
    expect(stripe.count('GET', `/v1/subscriptions/${sub.id}`)).toBe(before);

    // An older "active, renewing" notification arriving late doesn't undo the cancellation.
    const late = { id: `evt_late_${sub.id}`, type: 'customer.subscription.updated', data: { object: { ...sub, cancel_at_period_end: false } } };
    expect((await webhook(late)).statusCode).toBe(200);
    expect((await premium(t, p)).status.renews).toBe(false);

    // A failed renewal: still on while Stripe retries, with the problem shown.
    sub.status = 'past_due';
    await webhook({ id: `evt_pd_${sub.id}`, type: 'customer.subscription.updated', data: { object: sub } });
    expect((await premium(t, p)).status).toMatchObject({ active: true, problem: 'payment_failed', renews: false });

    sub.status = 'canceled';
    sub.ended_at = Math.floor(Date.now() / 1000);
    await webhook({ id: `evt_end_${sub.id}`, type: 'customer.subscription.deleted', data: { object: sub } });
    expect((await premium(t, p)).status).toMatchObject({ active: false, manageable: true });
  });

  it('asks Stripe to retry when it can’t be processed, and ignores subscriptions that aren’t ours', async () => {
    const p = await createPerson(t, woman());
    const { sub } = await buy(p);
    stripe.failures.push({ match: new RegExp(`GET /v1/subscriptions/${sub.id}`), status: 500, times: 1 });
    const event = { id: `evt_retry_${sub.id}`, type: 'customer.subscription.updated', data: { object: sub } };
    expect((await webhook(event)).statusCode).toBe(500);
    expect((await webhook(event)).statusCode).toBe(200);

    const stranger = { id: 'sub_stranger', customer: 'cus_stranger', status: 'active', cancel_at_period_end: false, cancel_at: null, ended_at: null, metadata: {}, items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 86_400, price: { id: 'price_month' } }] } };
    stripe.subscriptions.set('sub_stranger', stranger);
    expect((await webhook({ id: 'evt_stranger', type: 'customer.subscription.created', data: { object: stranger } })).statusCode).toBe(200);
    expect((await t.pool.query(`select 1 from subscriptions where store_subscription_ref = 'sub_stranger'`)).rowCount).toBe(0);
  });

  it('opens Stripe’s billing page for people who have bought, including suspended accounts', async () => {
    const p = await createPerson(t, woman());
    expect(json<ApiErrorBody>(await post(t, p, '/v1/premium/portal')).error.code).toBe('no_billing');
    const { sub } = await buy(p);
    await webhook({ id: `evt_portal_${sub.id}`, type: 'customer.subscription.created', data: { object: sub } });
    await t.pool.query(`update users set status = 'suspended', suspended_until = now() + interval '3 days' where id = $1`, [p.userId]);
    const res = await post(t, p, '/v1/premium/portal');
    expect(res.statusCode).toBe(200);
    expect(json<PremiumRedirectDto>(res).url).toBe(`https://billing.stripe.test/p/session/${sub.customer}`);
    const call = stripe.requests.filter((r) => r.path === '/v1/billing_portal/sessions').pop()!;
    expect(call.form.get('return_url')).toBe('http://localhost:4000/premium');
    expect(call.form.get('configuration')).toBe('bpc_test123');
  });

  it('is in the data export and on the account in the console', async () => {
    const admin = await makeAdmin(t);
    const p = await createPerson(t, woman());
    const { sessionId, sub } = await buy(p);
    await post(t, p, '/v1/premium/checkout/sync', { sessionId });
    const exported = json<{
      premium: { stripeCustomerId: string; subscriptions: Array<{ store_subscription_ref: string; tier: string; status: string }> };
    }>(await get(t, p, '/v1/me/export'));
    expect(exported.premium.stripeCustomerId).toBe(sub.customer);
    expect(exported.premium.subscriptions).toMatchObject([{ store_subscription_ref: sub.id, tier: 'plus', status: 'active' }]);
    const detail = json<AdminUserDetailDto>(await get(t, admin, `/v1/admin/users/${p.userId}`));
    expect(detail.premium.subscriptions).toMatchObject([{ store: 'stripe', tier: 'plus', status: 'active', cancelAtPeriodEnd: false }]);
  });

  it('is cancelled before an account is deleted, and the account stays if it can’t be', async () => {
    const p = await createPerson(t, woman());
    const { sessionId, sub } = await buy(p);
    await post(t, p, '/v1/premium/checkout/sync', { sessionId });

    stripe.failures.push({ match: new RegExp(`DELETE /v1/subscriptions/${sub.id}`), status: 500, times: 1 });
    const failed = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(p.token), payload: { password: p.password } });
    expect(failed.statusCode).toBe(503);
    expect(json<ApiErrorBody>(failed).error.code).toBe('premium_cancel_failed');
    expect((await t.pool.query(`select 1 from users where id = $1`, [p.userId])).rowCount).toBe(1);
    expect(sub.status).toBe('active');

    const ok = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(p.token), payload: { password: p.password } });
    expect(ok.statusCode).toBe(204);
    expect(sub.status).toBe('canceled');
    expect((await t.pool.query(`select 1 from users where id = $1`, [p.userId])).rowCount).toBe(0);

    // Stripe's notification about it arrives after the account is gone: acknowledged, nothing stored.
    expect((await webhook({ id: `evt_gone_${sub.id}`, type: 'customer.subscription.deleted', data: { object: sub } })).statusCode).toBe(200);
  });

  it('copes with a subscription already cancelled at Stripe when the account is deleted', async () => {
    const p = await createPerson(t, woman());
    const { sessionId, sub } = await buy(p);
    await post(t, p, '/v1/premium/checkout/sync', { sessionId });
    sub.status = 'canceled'; // cancelled at Stripe; the notification never reached us
    const res = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(p.token), payload: { password: p.password } });
    expect(res.statusCode).toBe(204);
  });

  it('is cancelled when an account is banned', async () => {
    const admin = await makeAdmin(t);
    const p = await createPerson(t, woman());
    const { sessionId, sub } = await buy(p);
    await post(t, p, '/v1/premium/checkout/sync', { sessionId });
    const res = await post(t, admin, `/v1/admin/users/${p.userId}/action`, { action: 'ban', reason: 'Scam messages' });
    expect(res.statusCode).toBe(200);
    expect(sub.status).toBe('canceled');
    const { rows } = await t.pool.query(`select action from audit_log where target_id = $1 and action like 'premium.%'`, [p.userId]);
    expect(rows.map((r) => r.action)).toContain('premium.cancelled_for_ban');
  });

  it('says when the plans can’t be loaded rather than showing made-up ones', async () => {
    const fresh = await createTestContext({
      premium: {
        stripe: { secretKey: 'sk_test_fake123', webhookSecret: WEBHOOK_SECRET, prices: ['price_month'], portalConfiguration: null, apiBase: stripe.url, testMode: true },
      },
    });
    try {
      stripe.failures.push({ match: /GET \/v1\/prices\//, status: 500, times: 1 });
      const p = await createPerson(fresh, woman());
      const s = await premium(fresh, p);
      expect(s).toMatchObject({ available: false, plans: [] });
      expect(s.unavailableReason).toMatch(/couldn’t be loaded/);
      expect((await premium(fresh, p)).available).toBe(true);
    } finally {
      await fresh.close();
    }
  });
});
