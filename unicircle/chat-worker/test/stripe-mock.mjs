// A small stand-in for Stripe's API, enough for UniCircle's billing: customers, prices by lookup key,
// Checkout sessions, subscriptions and the billing page. The tests drive it through /__mock/* to
// play the part of a student paying (or a card failing), and get back the event Stripe would send.
import { createServer } from 'node:http';

const PRICES = [
  { id: 'price_month', object: 'price', lookup_key: 'unicircle_plus_monthly', unit_amount: 499, currency: 'gbp', recurring: { interval: 'month' }, metadata: { app: 'unicircle', price: 'plus_monthly' }, active: true },
  { id: 'price_year', object: 'price', lookup_key: 'unicircle_plus_annual', unit_amount: 3999, currency: 'gbp', recurring: { interval: 'year' }, metadata: { app: 'unicircle', price: 'plus_annual' }, active: true },
];

/** a[b][c]=1&l[0][p]=x -> { a: { b: { c: '1' } }, l: { 0: { p: 'x' } } } */
function nested(params) {
  const out = {};
  for (const [k, v] of params) {
    const path = k.replace(/\]/g, '').split('[');
    let o = out;
    path.forEach((p, i) => {
      if (i === path.length - 1) o[p] = v;
      else o = o[p] ??= {};
    });
  }
  return out;
}

export function startStripeMock(port) {
  const state = { customers: {}, sessions: {}, subs: {}, configs: [], idem: {}, calls: [], n: 0 };
  const id = (p) => `${p}_${++state.n}${Math.random().toString(36).slice(2, 8)}`;
  const event = (type, object) => ({ id: id('evt'), object: 'event', type, livemode: false, created: Math.floor(Date.now() / 1000), data: { object } });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    let raw = '';
    for await (const c of req) raw += c;
    const body = nested(new URLSearchParams(raw));
    const send = (status, j) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(j));
    };
    const p = url.pathname;
    if (!p.startsWith('/__mock')) {
      state.calls.push({ method: req.method, path: p, auth: req.headers.authorization || '', body });
      if (!/^Bearer sk_test_/.test(req.headers.authorization || '')) return send(401, { error: { message: 'Invalid API key' } });
    }
    const idem = req.headers['idempotency-key'];
    if (idem && state.idem[idem]) return send(200, state.idem[idem]);
    const remember = (j) => {
      if (idem) state.idem[idem] = j;
      return send(200, j);
    };

    // The test playing Stripe's side.
    if (p === '/__mock/complete') {
      const s = state.sessions[url.searchParams.get('session')];
      if (!s) return send(404, {});
      const price = PRICES.find((x) => x.id === s.line_items[0].price);
      const days = price.recurring.interval === 'year' ? 365 : 30;
      const sub = {
        id: id('sub'),
        object: 'subscription',
        customer: s.customer,
        status: 'active',
        livemode: false,
        created: Math.floor(Date.now() / 1000),
        cancel_at_period_end: false,
        cancel_at: null,
        metadata: s.subscription_data?.metadata || {},
        items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + days * 86400, price }] },
      };
      state.subs[sub.id] = sub;
      s.subscription = sub.id;
      s.status = 'complete';
      return send(200, event('checkout.session.completed', s));
    }
    if (p === '/__mock/set') {
      const sub = state.subs[url.searchParams.get('sub')];
      if (!sub) return send(404, {});
      sub.status = url.searchParams.get('status') || sub.status;
      if (url.searchParams.get('metadataApp')) sub.metadata = { ...sub.metadata, app: url.searchParams.get('metadataApp') };
      return send(200, event(sub.status === 'canceled' ? 'customer.subscription.deleted' : 'customer.subscription.updated', sub));
    }
    if (p === '/__mock/state') return send(200, state);

    if (p === '/v1/customers' && req.method === 'POST') {
      const c = { id: id('cus'), object: 'customer', name: body.name, metadata: body.metadata || {} };
      state.customers[c.id] = c;
      return remember(c);
    }
    if (p === '/v1/prices' && req.method === 'GET') {
      const keys = [...url.searchParams].filter(([k]) => k.startsWith('lookup_keys')).map(([, v]) => v);
      return send(200, { object: 'list', data: PRICES.filter((x) => keys.includes(x.lookup_key)) });
    }
    if (p === '/v1/checkout/sessions' && req.method === 'POST') {
      if (!state.customers[body.customer]) return send(400, { error: { message: 'No such customer' } });
      const s = { id: id('cs'), object: 'checkout.session', ...body, line_items: Object.values(body.line_items || {}), url: '', status: 'open', subscription: null };
      s.url = `https://checkout.stripe.test/pay/${s.id}`;
      state.sessions[s.id] = s;
      return send(200, s);
    }
    let m = /^\/v1\/subscriptions\/([\w]+)$/.exec(p);
    if (m) {
      const sub = state.subs[m[1]];
      if (!sub) return send(404, { error: { message: 'No such subscription' } });
      if (req.method === 'POST' && body.cancel_at_period_end) sub.cancel_at_period_end = body.cancel_at_period_end === 'true';
      if (req.method === 'DELETE') sub.status = 'canceled';
      return send(200, sub);
    }
    if (p === '/v1/subscriptions' && req.method === 'GET') {
      const customer = url.searchParams.get('customer');
      return send(200, { object: 'list', data: Object.values(state.subs).filter((x) => x.customer === customer) });
    }
    if (p === '/v1/billing_portal/configurations' && req.method === 'GET') return send(200, { object: 'list', data: state.configs });
    if (p === '/v1/billing_portal/configurations' && req.method === 'POST') {
      const c = { id: id('bpc'), object: 'billing_portal.configuration', active: true, metadata: body.metadata || {}, features: body.features };
      state.configs.push(c);
      return remember(c);
    }
    if (p === '/v1/billing_portal/sessions' && req.method === 'POST') return send(200, { id: id('bps'), url: `https://billing.stripe.test/p/${body.customer}`, configuration: body.configuration, return_url: body.return_url });
    send(404, { error: { message: `No mock for ${req.method} ${p}` } });
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ server, state, url: `http://localhost:${port}` })));
}
