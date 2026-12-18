// UniCircle Plus through Stripe (a stand-in Stripe, see stripe-mock.mjs): who can buy it, Checkout,
// signed webhooks, Plus allowances, cancelling and resuming, restoring, the billing page, other
// projects' subscriptions being ignored, and cancelling before an account is deleted.
import { createHmac } from 'node:crypto';
import { BASE, api, cleanup, done, ok, reg, student, verify } from './lib.mjs';
import { startStripeMock } from './stripe-mock.mjs';

const SECRET = process.env.WEBHOOK_SECRET;
const MOCK_PORT = Number(process.env.STRIPE_MOCK_PORT);
const APP = 'https://unicircle-fpnq.onrender.com';
const mock = await startStripeMock(MOCK_PORT);
const ctl = async (path) => (await fetch(mock.url + path)).json();

/** Posts an event to the server the way Stripe does, signed with the webhook secret. */
async function hook(evt, { secret = SECRET, t = Math.floor(Date.now() / 1000), sig } = {}) {
  const body = JSON.stringify(evt);
  const v1 = sig ?? createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  const r = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${v1}` }, body });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const plan = async (t) => (await api(t, '/api/plan')).json;

try {
  // Plans show that payments are on, in test mode.
  const U = await reg('Una Unverified');
  let p = await plan(U.token);
  ok(p.payments.on === true && p.payments.test === true, 'payments on, in test mode');
  ok(p.prices.plus_monthly.label === '£4.99 a month' && p.prices.plus_annual.label === '£39.99 a year', 'prices: £4.99 a month, £39.99 a year');
  ok((await api(U.token, '/api/billing/checkout', 'POST', { price: 'plus_monthly', returnUrl: APP })).json.code === 'verify', 'unconfirmed email: can’t buy Plus');
  ok((await api(null, '/api/billing/checkout', 'POST', { price: 'plus_monthly', returnUrl: APP })).status === 401, 'signed out: 401');

  // Checkout.
  const A = await student('Ada Payer', 'ada@manchester.ac.uk');
  ok((await api(A.token, '/api/billing/checkout', 'POST', { price: 'plus_weekly', returnUrl: APP })).status === 400, 'unknown price: 400');
  ok((await api(A.token, '/api/billing/checkout', 'POST', { price: 'plus_monthly', returnUrl: 'https://evil.example/plus' })).status === 400, 'return address on another site: refused');
  const co = await api(A.token, '/api/billing/checkout', 'POST', { price: 'plus_monthly', returnUrl: `${APP}/plus` });
  ok(co.status === 200 && /^https:\/\/checkout\.stripe\.test\//.test(co.json.url), 'checkout gives a Stripe Checkout link');
  let st = await ctl('/__mock/state');
  const session = Object.values(st.sessions).at(-1);
  ok(session.success_url === `${APP}/plus?checkout=done` && session.cancel_url === `${APP}/plus?checkout=cancelled`, 'Checkout sends the student back to the plan screen');
  ok(session.client_reference_id === A.id && session.subscription_data.metadata.uid === A.id && session.subscription_data.metadata.app === 'unicircle', 'the subscription is marked as UniCircle’s and this student’s');
  ok(session.line_items[0].price === 'price_month' && session.mode === 'subscription', 'monthly price, as a subscription');
  ok(st.calls.every((c) => c.auth === 'Bearer sk_test_mock'), 'the server uses its own Stripe key');
  const co2 = await api(A.token, '/api/billing/checkout', 'POST', { price: 'plus_monthly', returnUrl: APP });
  st = await ctl('/__mock/state');
  ok(co2.status === 200 && Object.keys(st.customers).length === 1, 'trying again reuses the same Stripe customer');
  ok((await plan(A.token)).plan === 'free', 'before paying: still Free');

  // Paying: Stripe sends checkout.session.completed.
  const paid = await ctl(`/__mock/complete?session=${session.id}`);
  ok((await hook(paid, { secret: 'whsec_wrong' })).status === 400, 'webhook with a wrong signature: refused');
  ok((await hook(paid, { t: Math.floor(Date.now() / 1000) - 600 })).status === 400, 'webhook signed 10 minutes ago: refused');
  ok((await plan(A.token)).plan === 'free', 'refused webhooks change nothing');
  const h = await hook(paid);
  ok(h.status === 200 && h.json.received, 'signed webhook accepted');
  p = await plan(A.token);
  ok(p.plan === 'plus' && p.limits.summaries === 30 && p.limits.transcribeMinutes === 300, 'paid: Plus, with Plus allowances');
  ok(p.subscription && p.subscription.price === 'plus_monthly' && p.subscription.renews && !p.subscription.cancelAtPeriodEnd && p.subscription.test, 'subscription: monthly, renews, test mode');
  ok((await hook(paid)).json.duplicate === true, 'the same event twice is only handled once');
  ok((await api(A.token, '/api/ai/revisionPlan', 'POST', { exam: { title: 'Exam', date: '2027-01-15', topics: [{ id: 't1', name: 'Memory', confidence: 1 }] }, today: '2026-12-18' })).status === 200, 'Plus: AI revision plan works');
  ok((await api(A.token, '/api/billing/checkout', 'POST', { price: 'plus_annual', returnUrl: APP })).json.code === 'already', 'already Plus: can’t buy it twice');

  // Cancel, then change of mind.
  p = (await api(A.token, '/api/billing/cancel', 'POST', {})).json;
  ok(p.plan === 'plus' && p.subscription.cancelAtPeriodEnd && p.subscription.endsAt && !p.subscription.renews, 'cancelled: Plus until the end of the paid period');
  p = (await api(A.token, '/api/billing/resume', 'POST', {})).json;
  ok(p.plan === 'plus' && !p.subscription.cancelAtPeriodEnd && p.subscription.renews, 'resumed: renews again');

  // Billing page.
  const portal = await api(A.token, '/api/billing/portal', 'POST', { returnUrl: APP });
  st = await ctl('/__mock/state');
  ok(portal.status === 200 && /^https:\/\/billing\.stripe\.test\//.test(portal.json.url) && st.configs.length === 1 && st.configs[0].metadata.app === 'unicircle', 'billing page with UniCircle’s own settings');
  await api(A.token, '/api/billing/portal', 'POST', { returnUrl: APP });
  ok((await ctl('/__mock/state')).configs.length === 1, 'billing page settings made once');

  // The subscription ends (card failed for good): back to Free, live on the socket too.
  const sub = Object.values(st.subs)[0];
  const ended = await ctl(`/__mock/set?sub=${sub.id}&status=canceled`);
  ok((await hook(ended)).status === 200 && (await plan(A.token)).plan === 'free', 'subscription ended: back to Free');
  ok((await plan(A.token)).subscription === null, 'no subscription shown after it ends');

  // Restore: Stripe has it active again (e.g. a missed webhook).
  await ctl(`/__mock/set?sub=${sub.id}&status=active`);
  const r = (await api(A.token, '/api/billing/sync', 'POST', {})).json;
  ok(r.plan === 'plus' && r.restored === true, 'Restore purchases: Plus found again');
  const B = await student('Ben Free', 'ben@manchester.ac.uk');
  ok((await api(B.token, '/api/billing/sync', 'POST', {})).json.restored === false, 'Restore with nothing bought: nothing found');

  // Other projects in the same Stripe account are ignored.
  const other = await ctl(`/__mock/set?sub=${sub.id}&status=active&metadataApp=undo`);
  const ig = await hook(other);
  ok(ig.status === 200 && ig.json.ignored === 'not ours', 'another project’s subscription: acknowledged and ignored');
  ok((await hook({ id: 'evt_live', type: 'customer.subscription.updated', livemode: true, data: { object: {} } })).json.ignored === 'mode', 'live-mode events ignored on a test key');

  // Download my data includes the subscription, without card details.
  const ex = (await api(A.token, '/api/me/export')).json;
  ok(ex.subscription && ex.subscription.status === 'active' && !JSON.stringify(ex.subscription).includes('cus_'), 'export: subscription, no Stripe ids');

  // Deleting the account cancels the subscription first.
  await ctl(`/__mock/set?sub=${sub.id}&metadataApp=unicircle`);
  ok((await api(A.token, '/api/me', 'DELETE')).status === 200, 'account deleted');
  st = await ctl('/__mock/state');
  ok(st.subs[sub.id].status === 'canceled' && st.calls.some((c) => c.method === 'DELETE' && c.path === `/v1/subscriptions/${sub.id}`), 'its subscription was cancelled at Stripe');
  ok((await hook(await ctl(`/__mock/set?sub=${sub.id}&status=active`))).status === 200, 'a late webhook for a deleted account is harmless');

  // The admin has Plus without paying.
  const O = await reg('Owner');
  await verify(O.token, 'owner@gmail.com');
  ok((await api(O.token, '/api/billing/checkout', 'POST', { price: 'plus_monthly', returnUrl: APP })).json.code === 'already', 'admin: already has Plus');
} finally {
  mock.server.close();
  await cleanup();
  done();
}
