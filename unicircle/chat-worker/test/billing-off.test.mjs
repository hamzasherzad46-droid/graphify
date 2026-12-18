// Payments that aren't fully set up. PHASE=live: a live Stripe key without PAYMENTS_LIVE stays off.
// PHASE=nokey: only the webhook secret is set (before the Stripe key is added), so other projects'
// events in the shared Stripe account are acknowledged, and UniCircle's are left for Stripe to retry.
import { createHmac } from 'node:crypto';
import { BASE, api, cleanup, done, ok, student } from './lib.mjs';

async function hook(evt, secret) {
  const raw = JSON.stringify(evt);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  const r = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${sig}` }, body: raw });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const ours = { id: 'evt_ours', type: 'customer.subscription.updated', livemode: false, data: { object: { id: 'sub_1', metadata: { app: 'unicircle', uid: 'u_1' } } } };
const theirs = { id: 'evt_theirs', type: 'customer.subscription.updated', livemode: false, data: { object: { id: 'sub_2', metadata: { app: 'undo' } } } };

try {
  const A = await student('Ada', 'ada@manchester.ac.uk');
  const p = (await api(A.token, '/api/plan')).json;
  ok(p.payments.on === false, `${process.env.PHASE}: payments off`);
  const c = await api(A.token, '/api/billing/checkout', 'POST', { price: 'plus_monthly', returnUrl: 'https://unicircle-fpnq.onrender.com' });
  ok(c.status === 503 && c.json.code === 'payments-off', 'checkout refused: Plus isn’t on sale');
  if (process.env.PHASE === 'live') {
    ok((await api(null, '/api/billing/webhook', 'POST', { id: 'evt_1', type: 'x' })).status === 503, 'webhook refused without a webhook secret');
  } else {
    ok((await hook(theirs, 'whsec_only')).json.ignored === 'not ours', 'another project’s event: acknowledged');
    ok((await hook(ours, 'whsec_only')).status === 503, 'UniCircle’s event before the key is added: Stripe retries later');
    ok((await hook(ours, 'whsec_wrong')).status === 400, 'wrong signature still refused');
  }
  ok((await api(A.token, '/api/me', 'DELETE')).status === 200, 'deleting an account with no subscription works');
} finally {
  await cleanup();
  done();
}
