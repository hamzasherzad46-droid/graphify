import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { StripeCheckoutSession, StripePrice, StripeSubscription, StripeVerificationSession } from '../src/premium/stripe';

/** The keys the stand-in accepts: a secret key, and a restricted key that may read sensitive Identity results. */
export const FAKE_SECRET_KEY = 'sk_test_fake123';
export const FAKE_IDENTITY_KEY = 'rk_test_identity123';

/**
 * A stand-in for the parts of Stripe's API that Premium calls, for tests only. It answers in the
 * shapes of Stripe's API version 2026-11-18 (checked against Stripe's own library) and records
 * every request, so tests can check exactly what would have been sent to Stripe.
 */
export interface RecordedRequest {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  form: URLSearchParams;
}

export class FakeStripe {
  readonly prices = new Map<string, StripePrice>();
  readonly sessions = new Map<string, StripeCheckoutSession & { _params: URLSearchParams }>();
  readonly subscriptions = new Map<string, StripeSubscription>();
  /** Stripe Identity sessions, with the date of birth Stripe would read off the ID. */
  readonly verifications = new Map<string, StripeVerificationSession & { _params: URLSearchParams; _dob: { day: number; month: number; year: number } | null }>();
  readonly requests: RecordedRequest[] = [];
  /** Answer the next N requests matching this with an error. */
  failures: Array<{ match: RegExp; status: number; times: number }> = [];
  private counter = 0;
  private server: Server | null = null;
  url = '';

  /** Where the hosted pages (Checkout, billing page) would be. A local harness can point these at its own pages. */
  constructor(
    private readonly pages: { checkout: string; portal: string; identity?: string } = {
      checkout: 'https://checkout.stripe.test/c/pay',
      portal: 'https://billing.stripe.test/p/session',
    },
  ) {}

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const [path, query] = (req.url ?? '').split('?');
        const form = new URLSearchParams(req.method === 'GET' ? (query ?? '') : body);
        this.requests.push({ method: req.method!, path: path!, headers: req.headers, form });
        const send = (status: number, data: unknown) => {
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(JSON.stringify(data));
        };
        const fail = this.failures.find((f) => f.times > 0 && f.match.test(`${req.method} ${path}`));
        if (fail) {
          fail.times -= 1;
          return send(fail.status, { error: { type: 'api_error', message: 'Simulated failure' } });
        }
        const key = req.headers.authorization?.replace(/^Bearer /, '');
        if (key !== FAKE_SECRET_KEY && key !== FAKE_IDENTITY_KEY) {
          return send(401, { error: { type: 'invalid_request_error', message: 'Invalid API Key provided' } });
        }
        send(...this.route(req.method!, path!, form, key));
      });
    });
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server!.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server?.close(resolve));
  }

  private missing(what: string): [number, unknown] {
    return [404, { error: { type: 'invalid_request_error', code: 'resource_missing', message: `No such ${what}` } }];
  }

  private route(method: string, path: string, form: URLSearchParams, key: string): [number, unknown] {
    let m: RegExpMatchArray | null;
    if (method === 'POST' && path === '/v1/identity/verification_sessions') {
      const id = `vs_test_${++this.counter}abc`;
      const v = {
        id,
        object: 'identity.verification_session' as const,
        status: 'requires_input',
        type: form.get('type') ?? 'document',
        livemode: false,
        client_reference_id: form.get('client_reference_id'),
        metadata: { user_id: form.get('metadata[user_id]') ?? '', age_check_id: form.get('metadata[age_check_id]') ?? '' },
        url: `${this.pages.identity ?? 'https://verify.stripe.test/start'}/${id}`,
        last_error: null,
        verified_outputs: null,
        _params: form,
        _dob: null,
      };
      this.verifications.set(id, v);
      return [200, this.publicVerification(v, false)];
    }
    if ((m = path.match(/^\/v1\/identity\/verification_sessions\/([^/]+)(\/cancel)?$/))) {
      const v = this.verifications.get(decodeURIComponent(m[1]!));
      if (!v) return this.missing('identity.verification_session');
      if (method === 'POST' && m[2]) {
        if (v.status !== 'requires_input') {
          return [400, { error: { type: 'invalid_request_error', message: `This VerificationSession is ${v.status} and can't be canceled.` } }];
        }
        v.status = 'canceled';
        return [200, this.publicVerification(v, false)];
      }
      if (method === 'GET') {
        const wantsDob = [...form.entries()].some(([k, val]) => k.startsWith('expand') && val === 'verified_outputs.dob');
        // Like Stripe: sensitive results only for a restricted key allowed to read them.
        if (wantsDob && key !== FAKE_IDENTITY_KEY) {
          return [403, { error: { type: 'invalid_request_error', message: 'To access sensitive verification results, configure a restricted API key with appropriate permissions.' } }];
        }
        return [200, this.publicVerification(v, wantsDob)];
      }
    }
    if (method === 'GET' && (m = path.match(/^\/v1\/prices\/([^/]+)$/))) {
      const price = this.prices.get(decodeURIComponent(m[1]!));
      return price ? [200, price] : this.missing('price');
    }
    if (method === 'POST' && path === '/v1/checkout/sessions') {
      const id = `cs_test_${++this.counter}abc`;
      const session = {
        id,
        url: `${this.pages.checkout}/${id}`,
        mode: form.get('mode')!,
        status: 'open',
        client_reference_id: form.get('client_reference_id'),
        customer: form.get('customer'),
        subscription: null,
        metadata: { user_id: form.get('metadata[user_id]') ?? '' },
        _params: form,
      };
      this.sessions.set(id, session);
      return [200, this.publicSession(session)];
    }
    if (method === 'GET' && (m = path.match(/^\/v1\/checkout\/sessions\/([^/]+)$/))) {
      const s = this.sessions.get(m[1]!);
      return s ? [200, this.publicSession(s)] : this.missing('checkout.session');
    }
    if (method === 'POST' && path === '/v1/billing_portal/sessions') {
      return [200, { id: 'bps_1', url: `${this.pages.portal}/${form.get('customer')}`, return_url: form.get('return_url') }];
    }
    if ((m = path.match(/^\/v1\/subscriptions\/([^/]+)$/))) {
      const sub = this.subscriptions.get(m[1]!);
      if (!sub) return this.missing('subscription');
      if (method === 'GET') return [200, form.getAll('expand[0]').includes('items.data.price.product') ? this.expanded(sub) : sub];
      if (method === 'DELETE') {
        if (sub.status === 'canceled') {
          return [400, { error: { type: 'invalid_request_error', message: 'This subscription has already been canceled.' } }];
        }
        sub.status = 'canceled';
        sub.ended_at = Math.floor(Date.now() / 1000);
        return [200, sub];
      }
    }
    return [404, { error: { type: 'invalid_request_error', message: `Unrecognized request URL (${method}: ${path})` } }];
  }

  /** The subscription with each item's full product, as Stripe answers `expand[]=items.data.price.product`. */
  private expanded(sub: StripeSubscription): StripeSubscription {
    return {
      ...sub,
      items: {
        data: sub.items.data.map((item) => ({ ...item, price: { ...item.price, product: this.prices.get(item.price.id)?.product } })),
      },
    };
  }

  private publicVerification(v: StripeVerificationSession & { _params: URLSearchParams; _dob: unknown }, withDob: boolean): StripeVerificationSession {
    const { _params, _dob, ...rest } = v;
    void _params;
    const verified = rest.status === 'verified';
    return {
      ...rest,
      url: rest.status === 'requires_input' ? rest.url : null,
      verified_outputs: verified ? (withDob ? { dob: _dob as { day: number; month: number; year: number } | null } : {}) : null,
    };
  }

  /** What happens on Stripe's page: the person finishes (or not), and Stripe decides. */
  finishVerification(
    id: string,
    o: { status: 'verified' | 'processing' | 'requires_input' | 'canceled'; dob?: { day: number; month: number; year: number } | null; error?: string; livemode?: boolean },
  ): void {
    const v = this.verifications.get(id)!;
    v.status = o.status;
    v._dob = o.dob ?? null;
    v.last_error = o.error ? { code: o.error, reason: `Simulated ${o.error}` } : null;
    if (o.livemode !== undefined) v.livemode = o.livemode;
  }

  publicSession(s: StripeCheckoutSession & { _params?: URLSearchParams }): StripeCheckoutSession {
    const { _params, ...rest } = s;
    void _params;
    return rest;
  }

  /** `productTier` sets the product's `undo_tier` label; without it the product has no label (UNDO+). */
  addPrice(id: string, o: Partial<StripePrice> & { productName?: string; productActive?: boolean; productTier?: string } = {}): void {
    const { productName, productActive, productTier, ...rest } = o;
    this.prices.set(id, {
      id,
      active: true,
      currency: 'gbp',
      unit_amount: 1999,
      type: 'recurring',
      recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
      tax_behavior: 'inclusive',
      nickname: null,
      product: {
        id: productTier ? `prod_${productTier}` : 'prod_premium',
        name: productName ?? 'UNDO Premium',
        active: productActive ?? true,
        metadata: productTier ? { undo_tier: productTier } : {},
      },
      ...rest,
    });
  }

  /** What happens when the person pays: Stripe makes a customer and a subscription. */
  completeCheckout(sessionId: string, o: { status?: string; days?: number } = {}): StripeSubscription {
    const s = this.sessions.get(sessionId)!;
    const customer = (s.customer as string | null) ?? `cus_test_${++this.counter}`;
    const subId = `sub_test_${++this.counter}`;
    const sub: StripeSubscription = {
      id: subId,
      customer,
      status: o.status ?? 'active',
      cancel_at_period_end: false,
      cancel_at: null,
      ended_at: null,
      metadata: { user_id: s._params.get('subscription_data[metadata][user_id]') ?? '' },
      items: {
        data: [
          {
            current_period_end: Math.floor(Date.now() / 1000) + (o.days ?? 30) * 86_400,
            price: this.itemPrice(s._params.get('line_items[0][price]')!),
          },
        ],
      },
    };
    this.subscriptions.set(subId, sub);
    Object.assign(s, { status: 'complete', customer, subscription: subId });
    return sub;
  }

  /** A subscription item's price: the product is only an id unless expanded. */
  private itemPrice(priceId: string): { id: string; product?: string } {
    const product = this.prices.get(priceId)?.product;
    return { id: priceId, product: typeof product === 'string' ? product : product?.id };
  }

  /** What switching plan in Stripe's billing page does: the subscription's item moves to another price. */
  switchPrice(subId: string, priceId: string): void {
    const sub = this.subscriptions.get(subId)!;
    sub.items.data[0]!.price = this.itemPrice(priceId);
  }

  count(method: string, pathPrefix: string): number {
    return this.requests.filter((r) => r.method === method && r.path.startsWith(pathPrefix)).length;
  }
}
