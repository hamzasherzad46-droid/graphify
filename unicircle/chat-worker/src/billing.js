/**
 * The Hub's payments part: UniCircle Plus through Stripe. The server decides who has Plus, from
 * Stripe's own records; the app only shows it.
 *
 *   POST /api/billing/checkout  { price: 'plus_monthly' | 'plus_annual', returnUrl }  -> { url } (Stripe Checkout)
 *   POST /api/billing/sync      asks Stripe again (after Checkout, and "Restore purchases") -> plan
 *   POST /api/billing/cancel    Plus stops at the end of the period already paid for -> plan
 *   POST /api/billing/resume    undoes that -> plan
 *   POST /api/billing/portal    { returnUrl } -> { url } (Stripe's page for cards and receipts)
 *   POST /api/billing/webhook   from Stripe, signed with STRIPE_WEBHOOK_SECRET
 *
 * Settings: STRIPE_SECRET_KEY (a test key, sk_test_ or rk_test_, unless PAYMENTS_LIVE is "1"),
 * STRIPE_WEBHOOK_SECRET, and APP_ORIGINS (where Checkout may send people back to). Stripe holds the
 * prices, found by their lookup keys, so no price ids are needed here. STRIPE_API_BASE points the
 * tests at a stand-in Stripe.
 *
 * The Stripe account is shared with other projects, so only subscriptions marked app=unicircle
 * count, and webhooks for anything else are acknowledged and ignored.
 */
import { PRICES } from './plans.js';
import { HttpError } from './util.js';

export const BILLING_SCHEMA = `
  CREATE TABLE IF NOT EXISTS billing (uid TEXT PRIMARY KEY, customer TEXT NOT NULL, sub TEXT, status TEXT, price TEXT, period_end INTEGER, cancel_at INTEGER, cancel_end INTEGER NOT NULL DEFAULT 0, live INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS billing_customer ON billing (customer);
  CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID;
`;

const APP = 'unicircle';
const LOOKUP = { plus_monthly: 'unicircle_plus_monthly', plus_annual: 'unicircle_plus_annual' };
/** Statuses that keep Plus on. past_due: Stripe is still retrying the card. */
const PAID = new Set(['active', 'trialing', 'past_due']);
/** Webhooks can arrive a little after a renewal, so Plus doesn't drop the moment a period ends. */
const GRACE = 2 * 86_400_000;
const DEFAULT_ORIGINS = ['https://unicircle-fpnq.onrender.com', 'http://localhost:8081', 'http://localhost:8112'];

/** Stripe's form encoding, with nested keys: { a: { b: 1 }, l: [{ p: 'x' }] } -> a[b]=1&l[0][p]=x */
function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

class StripeError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const toMs = (sec) => (typeof sec === 'number' && sec > 0 ? sec * 1000 : null);

/** The end of the period paid for. Newer Stripe versions keep it on the subscription's items. */
function periodEnd(sub) {
  if (sub.current_period_end) return toMs(sub.current_period_end);
  const ends = (sub.items?.data || []).map((i) => i.current_period_end).filter(Boolean);
  return ends.length ? toMs(Math.max(...ends)) : null;
}

function priceKey(sub) {
  const price = sub.items?.data?.[0]?.price || {};
  if (price.lookup_key === LOOKUP.plus_annual || price.metadata?.price === 'plus_annual') return 'plus_annual';
  if (price.lookup_key === LOOKUP.plus_monthly || price.metadata?.price === 'plus_monthly') return 'plus_monthly';
  return price.recurring?.interval === 'year' ? 'plus_annual' : 'plus_monthly';
}

/** Hex HMAC-SHA256, for checking Stripe's webhook signatures. */
async function hmacHex(secret, data) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export const billingMethods = {
  /** Whether payments are switched on here, and whether they're Stripe's test mode. Live keys stay off until PAYMENTS_LIVE is "1". */
  paymentsInfo() {
    const key = String(this.env.STRIPE_SECRET_KEY || '');
    if (!key) return { on: false };
    const test = /^(sk|rk)_test_/.test(key);
    if (!test && this.env.PAYMENTS_LIVE !== '1') return { on: false };
    return { on: true, test };
  },

  billingRow(uid) {
    return this.sql.exec('SELECT * FROM billing WHERE uid = ?', uid).toArray()[0] || null;
  },

  /** Plus from a paid subscription (the admin's Plus comes from planOf). */
  hasPlus(u) {
    const r = this.billingRow(u.id);
    return !!r && PAID.has(r.status) && (r.period_end || 0) + GRACE > Date.now();
  },

  /** The subscription as the app shows it, or null. */
  subscriptionView(u) {
    const r = this.billingRow(u.id);
    if (!r || !r.sub || !PAID.has(r.status)) return null;
    const end = r.period_end ? new Date(r.period_end).toISOString() : undefined;
    const stopping = !!r.cancel_end || !!r.cancel_at;
    return {
      status: r.status,
      price: r.price,
      ...(stopping ? { endsAt: r.cancel_at ? new Date(r.cancel_at).toISOString() : end } : { renews: end }),
      cancelAtPeriodEnd: stopping,
      test: !r.live,
    };
  },

  async stripe(method, path, params, idempotencyKey) {
    const base = String(this.env.STRIPE_API_BASE || 'https://api.stripe.com').replace(/\/$/, '');
    const body = params ? form(params).toString() : '';
    const url = `${base}/v1/${path}${method === 'GET' && body ? `?${body}` : ''}`;
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.env.STRIPE_SECRET_KEY}`,
          ...(method === 'GET' ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }),
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: method === 'GET' ? undefined : body,
      });
    } catch (e) {
      throw new StripeError(`Stripe couldn't be reached: ${e.message}`, 502);
    }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new StripeError(j.error?.message || `Stripe said ${res.status}`, res.status, j.error?.code);
    return j;
  },

  /** Problems talking to Stripe become something the app can show. */
  billingFailure(e) {
    if (e instanceof HttpError) return e;
    console.error('stripe', e.status, e.message);
    return new HttpError(502, 'Payments aren’t working right now. Nothing was charged. Try again in a few minutes.', 'payments-failed');
  },

  paymentsOn() {
    if (!this.paymentsInfo().on) throw new HttpError(503, 'Plus isn’t on sale yet.', 'payments-off');
  },

  /** Where Stripe may send the student back to: only the app's own pages. */
  returnTo(returnUrl) {
    const allowed = String(this.env.APP_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean);
    let u;
    try {
      u = new URL(String(returnUrl || ''));
    } catch {
      throw new HttpError(400, 'Open this from UniCircle.');
    }
    if (!(allowed.length ? allowed : DEFAULT_ORIGINS).includes(u.origin)) throw new HttpError(400, 'Open this from UniCircle.');
    return `${u.origin}/plus`;
  },

  async priceId(key) {
    this.priceIds ??= {};
    if (this.priceIds[key]) return this.priceIds[key];
    const list = await this.stripe('GET', 'prices', { lookup_keys: [LOOKUP[key]], active: 'true', limit: 1 });
    const id = list.data?.[0]?.id;
    if (!id) throw new HttpError(503, 'Plus isn’t on sale yet.', 'payments-off');
    this.priceIds[key] = id;
    return id;
  },

  async customerFor(u) {
    const r = this.billingRow(u.id);
    if (r?.customer) return r.customer;
    // The same key twice gives the same customer, so two taps at once can't make two.
    const c = await this.stripe('POST', 'customers', { name: u.name, metadata: { app: APP, uid: u.id } }, `${APP}-customer-${u.id}`);
    const again = this.billingRow(u.id);
    if (again?.customer) return again.customer;
    this.sql.exec('INSERT INTO billing (uid, customer, updated) VALUES (?, ?, ?)', u.id, c.id, Date.now());
    return c.id;
  },

  async checkout(u, body) {
    this.paymentsOn();
    if (u.suspended) throw new HttpError(403, 'Your account is suspended.', 'suspended');
    if (this.codesOn && !u.verified) throw new HttpError(403, 'Confirm your university email first.', 'verify');
    if (this.isAdmin(u)) throw new HttpError(409, 'You already have Plus as the admin.', 'already');
    if (this.hasPlus(u)) throw new HttpError(409, 'You already have Plus.', 'already');
    const key = String(body.price || '');
    if (!PRICES[key]) throw new HttpError(400, 'Choose monthly or yearly.');
    const back = this.returnTo(body.returnUrl);
    if (!this.allow(`checkout:${u.id}`, 10, 3_600_000)) throw new HttpError(429, 'Too many tries. Wait a few minutes.');
    try {
      const [customer, price] = [await this.customerFor(u), await this.priceId(key)];
      const session = await this.stripe('POST', 'checkout/sessions', {
        mode: 'subscription',
        customer,
        client_reference_id: u.id,
        line_items: [{ price, quantity: 1 }],
        success_url: `${back}?checkout=done`,
        cancel_url: `${back}?checkout=cancelled`,
        locale: 'en-GB',
        metadata: { app: APP, uid: u.id, price: key },
        subscription_data: { metadata: { app: APP, uid: u.id, price: key } },
      });
      return { url: session.url };
    } catch (e) {
      throw this.billingFailure(e);
    }
  },

  /** Saves what Stripe says about a subscription, and tells the student's phones. */
  applySubscription(uid, customer, sub) {
    const values = [
      customer,
      sub?.id || null,
      sub?.status || null,
      sub ? priceKey(sub) : null,
      sub ? periodEnd(sub) : null,
      sub ? toMs(sub.cancel_at) : null,
      sub?.cancel_at_period_end ? 1 : 0,
      sub?.livemode ? 1 : 0,
      Date.now(),
    ];
    if (this.billingRow(uid)) this.sql.exec('UPDATE billing SET customer = ?, sub = ?, status = ?, price = ?, period_end = ?, cancel_at = ?, cancel_end = ?, live = ?, updated = ? WHERE uid = ?', ...values, uid);
    else this.sql.exec('INSERT INTO billing (customer, sub, status, price, period_end, cancel_at, cancel_end, live, updated, uid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...values, uid);
    const u = this.user(uid);
    if (u) this.push(uid, this.snapshot(u));
  },

  /** The subscription that counts for this customer: a paid one if there is one, else the newest. */
  pickSubscription(list) {
    const ours = (list || []).filter((s) => s.metadata?.app === APP);
    return ours.find((s) => PAID.has(s.status)) || ours.sort((a, b) => (b.created || 0) - (a.created || 0))[0] || null;
  },

  /** Asks Stripe again: after Checkout, and for "Restore purchases". */
  async syncBilling(u) {
    if (!this.allow(`sync:${u.id}`, 30, 3_600_000)) throw new HttpError(429, 'Too many tries. Wait a few minutes.');
    const r = this.billingRow(u.id);
    if (!r?.customer || !this.paymentsInfo().on) return { ...this.planInfo(u), restored: false };
    try {
      const subs = await this.stripe('GET', 'subscriptions', { customer: r.customer, status: 'all', limit: 20 });
      const sub = this.pickSubscription(subs.data);
      const fresh = this.user(u.id);
      if (!fresh) throw new HttpError(401, 'Not signed in');
      this.applySubscription(fresh.id, r.customer, sub);
      return { ...this.planInfo(fresh), restored: this.hasPlus(fresh) };
    } catch (e) {
      throw this.billingFailure(e);
    }
  },

  async setCancel(u, stop) {
    this.paymentsOn();
    const r = this.billingRow(u.id);
    if (!r?.sub || !PAID.has(r.status)) throw new HttpError(404, 'You don’t have a Plus subscription.', 'none');
    try {
      const sub = await this.stripe('POST', `subscriptions/${encodeURIComponent(r.sub)}`, { cancel_at_period_end: stop ? 'true' : 'false' });
      this.applySubscription(u.id, r.customer, sub);
      return this.planInfo(this.user(u.id) || u);
    } catch (e) {
      throw this.billingFailure(e);
    }
  },

  async portal(u, body) {
    this.paymentsOn();
    const r = this.billingRow(u.id);
    if (!r?.customer) throw new HttpError(404, 'You don’t have a Plus subscription.', 'none');
    const back = this.returnTo(body.returnUrl);
    try {
      const session = await this.stripe('POST', 'billing_portal/sessions', { customer: r.customer, return_url: back, configuration: await this.portalConfig() });
      return { url: session.url };
    } catch (e) {
      throw this.billingFailure(e);
    }
  },

  /** UniCircle's own settings for Stripe's billing page (the account's default belongs to another project). */
  async portalConfig() {
    if (this.portalId) return this.portalId;
    const list = await this.stripe('GET', 'billing_portal/configurations', { active: 'true', limit: 100 });
    let conf = (list.data || []).find((c) => c.metadata?.app === APP);
    conf ??= await this.stripe(
      'POST',
      'billing_portal/configurations',
      {
        business_profile: { headline: 'UniCircle Plus' },
        features: {
          invoice_history: { enabled: 'true' },
          payment_method_update: { enabled: 'true' },
          subscription_cancel: { enabled: 'true', mode: 'at_period_end' },
        },
        metadata: { app: APP },
      },
      `${APP}-portal-config-1`,
    );
    this.portalId = conf.id;
    return conf.id;
  },

  /**
   * Stripe tells us about payments here. The signature proves it's Stripe; then the subscription is
   * read again from Stripe, so events arriving out of order can't leave an old state behind.
   */
  async stripeWebhook(request) {
    const secret = String(this.env.STRIPE_WEBHOOK_SECRET || '');
    if (!secret) throw new HttpError(503, 'Payments aren’t set up.');
    const raw = await request.text();
    if (raw.length > 512_000) throw new HttpError(413, 'Too large');
    const header = request.headers.get('Stripe-Signature') || '';
    const t = Number((/(?:^|,)t=(\d+)/.exec(header) || [])[1]);
    const sigs = [...header.matchAll(/(?:^|,)v1=([0-9a-f]+)/g)].map((m) => m[1]);
    if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) throw new HttpError(400, 'Bad signature');
    const expected = await hmacHex(secret, `${t}.${raw}`);
    if (!sigs.some((s) => sameText(s, expected))) throw new HttpError(400, 'Bad signature');
    let event;
    try {
      event = JSON.parse(raw);
    } catch {
      throw new HttpError(400, 'Invalid JSON');
    }
    if (!event?.id || !event.type) throw new HttpError(400, 'Invalid event');
    const key = String(this.env.STRIPE_SECRET_KEY || '');
    if (key && !!event.livemode === /^(sk|rk)_test_/.test(key)) return { received: true, ignored: 'mode' };
    if (this.sql.exec('SELECT 1 FROM stripe_events WHERE id = ?', event.id).toArray().length) return { received: true, duplicate: true };
    const obj = event.data?.object || {};
    let subId = null;
    let uid = null;
    if (event.type === 'checkout.session.completed' && obj.metadata?.app === APP) {
      subId = obj.subscription;
      uid = obj.client_reference_id || obj.metadata?.uid;
    } else if (event.type.startsWith('customer.subscription.') && obj.metadata?.app === APP) {
      subId = obj.id;
      uid = obj.metadata?.uid;
    }
    // The Stripe account is shared: other projects' events are acknowledged so Stripe doesn't retry them.
    if (!subId || !uid) {
      this.sql.exec('INSERT OR IGNORE INTO stripe_events (id, at) VALUES (?, ?)', event.id, Date.now());
      return { received: true, ignored: 'not ours' };
    }
    // Ours, but the key isn't set yet: Stripe tries again later.
    if (!key) throw new HttpError(503, 'Payments aren’t set up.');
    let sub;
    try {
      sub = await this.stripe('GET', `subscriptions/${encodeURIComponent(subId)}`);
    } catch (e) {
      // Not saved as handled, so Stripe sends it again later.
      throw new HttpError(503, `Couldn't read the subscription: ${e.message}`);
    }
    const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
    const row = this.billingRow(uid);
    // Only for the account the subscription was made for, and never moved to another customer.
    if (this.user(uid) && (!row || row.customer === customer)) this.applySubscription(uid, customer, sub);
    this.sql.exec('INSERT OR IGNORE INTO stripe_events (id, at) VALUES (?, ?)', event.id, Date.now());
    this.sql.exec('DELETE FROM stripe_events WHERE at < ?', Date.now() - 30 * 86_400_000);
    return { received: true };
  },

  /** Before an account is deleted, its subscription is cancelled, so nobody is charged for an account that's gone. */
  async cancelBeforeDelete(u) {
    const r = this.billingRow(u.id);
    if (r?.sub && PAID.has(r.status) && this.env.STRIPE_SECRET_KEY) {
      try {
        await this.stripe('DELETE', `subscriptions/${encodeURIComponent(r.sub)}`);
      } catch (e) {
        if (e.status !== 404) throw new HttpError(502, 'We couldn’t cancel your Plus subscription, so your account wasn’t deleted. Try again in a few minutes.', 'payments-failed');
      }
    }
  },

  /** For Download my data: the subscription, without card details (Stripe holds those, not UniCircle). */
  billingExport(u) {
    const r = this.billingRow(u.id);
    if (!r) return null;
    return { status: r.status || 'none', price: r.price, periodEnd: r.period_end ? new Date(r.period_end).toISOString() : null, cancelAtPeriodEnd: !!r.cancel_end, test: !r.live };
  },
};
