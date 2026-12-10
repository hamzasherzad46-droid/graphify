import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/**
 * A small client for the parts of Stripe's API that Premium uses, over plain HTTPS (form-encoded
 * requests, as Stripe's API takes them). Pinned to the API version these shapes were checked
 * against (Stripe's own library, version 23.2.0).
 */
export const STRIPE_API_VERSION = '2026-11-18.endive';

export class StripeError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string | null,
    message: string,
  ) {
    super(message);
    this.name = 'StripeError';
  }
}

export interface StripePrice {
  id: string;
  active: boolean;
  currency: string;
  unit_amount: number | null;
  type: 'one_time' | 'recurring';
  recurring: { interval: 'day' | 'week' | 'month' | 'year'; interval_count: number; usage_type?: string } | null;
  tax_behavior: 'inclusive' | 'exclusive' | 'unspecified' | null;
  nickname: string | null;
  product: string | StripeProduct;
}

export interface StripeProduct {
  id: string;
  name: string;
  active?: boolean;
  /** UNDO reads `undo_tier` ("plus" or "undux") from here. */
  metadata?: Record<string, string>;
}

export interface StripeSubscription {
  id: string;
  customer: string | { id: string };
  status: string;
  cancel_at_period_end: boolean;
  cancel_at: number | null;
  ended_at: number | null;
  metadata: Record<string, string>;
  /** Older API versions only: newer ones keep the period on each item. */
  current_period_end?: number;
  /** `price.product` is the full product only when asked for (see getSubscription). */
  items: { data: Array<{ current_period_end?: number; price: { id: string; product?: string | StripeProduct } }> };
}

/** Stripe Identity: a photo ID checked against a selfie (only the fields UNDO reads). */
export interface StripeVerificationSession {
  id: string;
  object: 'identity.verification_session';
  status: 'requires_input' | 'processing' | 'verified' | 'canceled' | string;
  type: string;
  livemode: boolean;
  client_reference_id: string | null;
  metadata: Record<string, string>;
  /** Single use, valid for 48 hours: never stored or logged. */
  url: string | null;
  last_error: { code: string | null; reason: string | null } | null;
  /** `dob` is only there when asked for, with a key allowed to read sensitive results. */
  verified_outputs?: { dob?: { day: number | null; month: number | null; year: number | null } | null } | null;
}

export interface StripeCheckoutSession {
  id: string;
  url: string | null;
  mode: string;
  status: string | null;
  client_reference_id: string | null;
  customer: string | { id: string } | null;
  subscription: string | { id: string } | null;
  metadata: Record<string, string> | null;
}

/** Stripe's bracket notation: {a: {b: 1}, c: [{d: 2}]} → a[b]=1&c[0][d]=2. */
export function formEncode(params: Record<string, unknown>): string {
  const out = new URLSearchParams();
  const add = (key: string, value: unknown) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) value.forEach((v, i) => add(`${key}[${i}]`, v));
    else if (typeof value === 'object') for (const [k, v] of Object.entries(value)) add(`${key}[${k}]`, v);
    else out.append(key, String(value));
  };
  for (const [k, v] of Object.entries(params)) add(k, v);
  return out.toString();
}

export const idOf = (v: string | { id: string } | null | undefined): string | null => (v == null ? null : typeof v === 'string' ? v : v.id);

export class StripeClient {
  constructor(
    private readonly secretKey: string,
    private readonly apiBase = 'https://api.stripe.com',
  ) {}

  private async request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, params?: Record<string, unknown>): Promise<T> {
    const body = params && method !== 'GET' ? formEncode(params) : undefined;
    const query = params && method === 'GET' ? `?${formEncode(params)}` : '';
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.secretKey}`,
      'stripe-version': STRIPE_API_VERSION,
    };
    if (body !== undefined) headers['content-type'] = 'application/x-www-form-urlencoded';
    // Safe to retry: Stripe returns the first result for a repeated key.
    if (method === 'POST') headers['idempotency-key'] = randomUUID();
    let res: Response;
    try {
      res = await fetch(`${this.apiBase}${path}${query}`, { method, headers, body, signal: AbortSignal.timeout(20_000) });
    } catch (err) {
      throw new StripeError(0, 'network_error', `Couldn't reach Stripe: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
    const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    if (!res.ok) {
      throw new StripeError(res.status, data?.error?.code ?? null, data?.error?.message ?? `Stripe answered ${res.status}`);
    }
    return data as T;
  }

  getPrice(id: string): Promise<StripePrice> {
    return this.request('GET', `/v1/prices/${encodeURIComponent(id)}`, { expand: ['product'] });
  }

  createCheckoutSession(params: {
    priceId: string;
    userId: string;
    customer: string | null;
    successUrl: string;
    cancelUrl: string;
  }): Promise<StripeCheckoutSession> {
    return this.request('POST', '/v1/checkout/sessions', {
      mode: 'subscription',
      line_items: [{ price: params.priceId, quantity: 1 }],
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      client_reference_id: params.userId,
      customer: params.customer ?? undefined,
      metadata: { user_id: params.userId },
      subscription_data: { metadata: { user_id: params.userId } },
      // UNDO sells as itself. Stripe's Managed Payments (Stripe as the seller, for an extra
      // fee) is on by default for new accounts, so it is turned off here explicitly.
      managed_payments: { enabled: false },
    });
  }

  getCheckoutSession(id: string): Promise<StripeCheckoutSession> {
    return this.request('GET', `/v1/checkout/sessions/${encodeURIComponent(id)}`);
  }

  /** `configuration` picks saved billing-page settings; without it Stripe uses the Dashboard's default. */
  createPortalSession(customer: string, returnUrl: string, configuration: string | null = null): Promise<{ url: string }> {
    return this.request('POST', '/v1/billing_portal/sessions', { customer, return_url: returnUrl, configuration: configuration ?? undefined });
  }

  /** With each item's product, so the tier it buys can be read from the product's `undo_tier`. */
  getSubscription(id: string): Promise<StripeSubscription> {
    return this.request('GET', `/v1/subscriptions/${encodeURIComponent(id)}`, { expand: ['items.data.price.product'] });
  }

  /**
   * An age check: a photo ID (passport, driving licence or national ID card) photographed live
   * with the camera, and a selfie that has to match it.
   */
  createVerificationSession(params: { userId: string; checkId: string; returnUrl: string }): Promise<StripeVerificationSession> {
    return this.request('POST', '/v1/identity/verification_sessions', {
      type: 'document',
      client_reference_id: params.userId,
      metadata: { user_id: params.userId, age_check_id: params.checkId },
      return_url: params.returnUrl,
      options: {
        document: {
          allowed_types: ['passport', 'driving_license', 'id_card'],
          require_live_capture: true,
          require_matching_selfie: true,
        },
      },
    });
  }

  /** With the date of birth read from the ID (Stripe only gives it to a key allowed to see it). */
  getVerificationSession(id: string): Promise<StripeVerificationSession> {
    return this.request('GET', `/v1/identity/verification_sessions/${encodeURIComponent(id)}`, { expand: ['verified_outputs.dob'] });
  }

  cancelVerificationSession(id: string): Promise<StripeVerificationSession> {
    return this.request('POST', `/v1/identity/verification_sessions/${encodeURIComponent(id)}/cancel`, {});
  }

  /** Ends a subscription now (used when the account is deleted). */
  cancelSubscription(id: string): Promise<StripeSubscription> {
    return this.request('DELETE', `/v1/subscriptions/${encodeURIComponent(id)}`);
  }
}

/** Stripe's default: events signed more than five minutes ago are refused (stops replays). */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * Checks a Stripe-Signature header ("t=<unix time>,v1=<hex>[,v1=…]"): an HMAC-SHA256, keyed with
 * the endpoint's signing secret, of "<t>.<raw body>". Any v1 signature may match.
 */
export function verifyStripeSignature(
  rawBody: Buffer,
  header: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  tolerance = SIGNATURE_TOLERANCE_SECONDS,
): boolean {
  let timestamp = -1;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.split('=');
    if (k?.trim() === 't') timestamp = Number.parseInt(v ?? '', 10);
    if (k?.trim() === 'v1' && v) signatures.push(v.trim());
  }
  if (!Number.isFinite(timestamp) || timestamp < 0 || !signatures.length) return false;
  if (nowSeconds - timestamp > tolerance) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest();
  return signatures.some((sig) => {
    const given = Buffer.from(sig, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** For tests and local checks: a header as Stripe would send it. */
export function signStripePayload(payload: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const sig = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

/** The Stripe client for this server's settings, or null when payments aren't set up. */
export function stripeFromConfig(config: { premium: { stripe: { secretKey: string; apiBase: string } | null } }): StripeClient | null {
  const s = config.premium.stripe;
  return s ? new StripeClient(s.secretKey, s.apiBase) : null;
}
