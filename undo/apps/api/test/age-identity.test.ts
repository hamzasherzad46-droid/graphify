import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AGE_CONFIRMATION_PHRASE, type AgeCheckStartDto, type AgeCheckStateDto, type CapabilitiesDto, type MeDto } from '@undo/shared';
import { signStripePayload } from '../src/premium/stripe';
import { auth, createTestContext, dobForAge, json, register, verifyEmail, type TestContext } from './helpers';
import { FakeStripe, FAKE_IDENTITY_KEY, FAKE_SECRET_KEY } from './fake-stripe';

const WEBHOOK_SECRET = 'whsec_identitytest123';

/** A date of birth as Stripe reports it, for someone `age` years old today. */
function stripeDob(age: number) {
  const [year, month, day] = dobForAge(age).split('-').map(Number) as [number, number, number];
  return { year, month, day };
}

describe('age check with Stripe Identity', () => {
  const stripe = new FakeStripe();
  let t: TestContext;

  beforeAll(async () => {
    await stripe.start();
    stripe.addPrice('price_month');
    t = await createTestContext({
      ageAssuranceProvider: 'stripe_identity',
      ageIdentity: { key: FAKE_IDENTITY_KEY, apiBase: stripe.url, testMode: true },
      premium: {
        stripe: {
          secretKey: FAKE_SECRET_KEY,
          webhookSecret: WEBHOOK_SECRET,
          prices: ['price_month'],
          portalConfiguration: null,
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

  async function person(o: { dateOfBirth?: string } = {}) {
    const r = await register(t, o);
    await verifyEmail(t, r.token, r.email);
    return r;
  }
  const start = (token: string) => t.app.inject({ method: 'POST', url: '/v1/age/checks', headers: auth(token) });
  const latest = (token: string) => t.app.inject({ method: 'GET', url: '/v1/age/checks/latest', headers: auth(token) });
  async function started(token: string) {
    const res = await start(token);
    expect(res.statusCode).toBe(200);
    const check = json<AgeCheckStartDto>(res);
    const { rows } = await t.pool.query<{ ref: string }>(`select provider_reference as ref from age_checks where id = $1`, [check.checkId]);
    return { ...check, sessionId: rows[0]!.ref };
  }
  async function state(token: string) {
    const res = await latest(token);
    expect(res.statusCode).toBe(200);
    return json<AgeCheckStateDto>(res);
  }

  it('says which provider runs the check, and that this is test mode', async () => {
    const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
    expect(caps.ageAssurance).toEqual({ provider: 'stripe_identity', highlyEffective: true, testMode: true });
  });

  it('needs a verified email first', async () => {
    const r = await register(t);
    expect((await start(r.token)).statusCode).toBe(403);
  });

  it('asks Stripe for a live photo ID matched to a selfie, and sends the person to Stripe’s page', async () => {
    const r = await person();
    const check = await started(r.token);
    expect(check).toMatchObject({ provider: 'stripe_identity', method: 'photo_id_matching', highlyEffective: true });
    expect(check.url).toBe(`https://verify.stripe.test/start/${check.sessionId}`);

    const sent = stripe.verifications.get(check.sessionId)!._params;
    expect(sent.get('type')).toBe('document');
    expect(sent.get('options[document][require_matching_selfie]')).toBe('true');
    expect(sent.get('options[document][require_live_capture]')).toBe('true');
    expect(sent.getAll('options[document][allowed_types][0]').concat(sent.getAll('options[document][allowed_types][1]'), sent.getAll('options[document][allowed_types][2]'))).toEqual([
      'passport',
      'driving_license',
      'id_card',
    ]);
    expect(sent.get('client_reference_id')).toBe(r.me.user.id);
    expect(sent.get('metadata[age_check_id]')).toBe(check.checkId);
    expect(sent.get('return_url')).toBe(`http://localhost:4000/onboarding/age-check?check=${check.checkId}`);

    const s = await state(r.token);
    expect(s).toMatchObject({ checkId: check.checkId, status: 'waiting', message: null });
    expect(s.me.user.ageStatus).toBe('pending');
  });

  it('passes an adult once Stripe has verified the ID, keeping the typed date of birth in test mode', async () => {
    const r = await person({ dateOfBirth: dobForAge(30) });
    const check = await started(r.token);
    stripe.finishVerification(check.sessionId, { status: 'processing' });
    expect((await state(r.token)).status).toBe('processing');

    stripe.finishVerification(check.sessionId, { status: 'verified', dob: { year: 1901, month: 1, day: 1 } });
    const s = await state(r.token);
    expect(s.status).toBe('passed');
    expect(s.me.user.ageStatus).toBe('verified');
    expect(s.me.user.age).toBe(30);
    expect(s.me.nextStep).toBe('profile');
    const audit = await t.pool.query(`select metadata from audit_log where action = 'age.verified' and target_id = $1`, [check.checkId]);
    expect(audit.rows[0]!.metadata).toMatchObject({ provider: 'stripe_identity', method: 'photo_id_matching', testMode: true, dateOfBirthCorrected: false });
    // Asking again changes nothing.
    expect((await state(r.token)).status).toBe('passed');
    expect((await start(r.token)).statusCode).toBe(409);
  });

  it('uses the date of birth on the ID in live mode, so the age shown is the real one', async () => {
    const r = await person({ dateOfBirth: dobForAge(25) });
    const check = await started(r.token);
    stripe.finishVerification(check.sessionId, { status: 'verified', dob: stripeDob(31), livemode: true });
    const s = await state(r.token);
    expect(s.status).toBe('passed');
    expect(s.me.user.age).toBe(31);
  });

  it('closes the account when the ID shows the person is under 18', async () => {
    const r = await person({ dateOfBirth: dobForAge(19) });
    const check = await started(r.token);
    stripe.finishVerification(check.sessionId, { status: 'verified', dob: stripeDob(16) });
    const res = await latest(r.token);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('underage');
    expect(res.json().error.message).toMatch(/under 18/);

    const { rows } = await t.pool.query(`select status, age_verified_at from users where id = $1`, [r.me.user.id]);
    expect(rows[0]).toEqual({ status: 'banned', age_verified_at: null });
    const row = await t.pool.query(`select status, failure_reason from age_checks where id = $1`, [check.checkId]);
    expect(row.rows[0]).toEqual({ status: 'failed', failure_reason: 'under_18' });
    // Every request with their session now gets the same explanation (the app signs out and shows
    // it), whichever screen asks first; and the email can't be used again.
    for (const url of ['/v1/age/checks/latest', '/v1/me']) {
      const again = await t.app.inject({ method: 'GET', url, headers: auth(r.token) });
      expect(again.statusCode).toBe(403);
      expect(again.json().error.code).toBe('underage');
    }
    const again = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email: r.email, password: 'another long password', dateOfBirth: dobForAge(30), acceptTerms: true },
    });
    expect(again.statusCode).toBe(403);
  });

  it('treats Stripe’s under-age code the same way', async () => {
    const r = await person();
    const check = await started(r.token);
    stripe.finishVerification(check.sessionId, { status: 'requires_input', error: 'under_supported_age' });
    expect((await latest(r.token)).statusCode).toBe(403);
    const { rows } = await t.pool.query(`select status from users where id = $1`, [r.me.user.id]);
    expect(rows[0]!.status).toBe('banned');
  });

  it('explains a failed attempt and lets the person try again', async () => {
    const r = await person();
    const first = await started(r.token);
    stripe.finishVerification(first.sessionId, { status: 'requires_input', error: 'selfie_face_mismatch' });
    const s = await state(r.token);
    expect(s.status).toBe('retry');
    expect(s.message).toMatch(/selfie didn’t match/);
    expect(s.me.user.ageStatus).toBe('failed');
    const row = await t.pool.query(`select status, failure_reason from age_checks where id = $1`, [first.checkId]);
    expect(row.rows[0]).toEqual({ status: 'failed', failure_reason: 'selfie_face_mismatch' });

    const second = await started(r.token);
    expect(second.checkId).not.toBe(first.checkId);
    expect((await state(r.token)).status).toBe('waiting');
  });

  it('replaces an unfinished check, cancelling it at Stripe', async () => {
    const r = await person();
    const first = await started(r.token);
    const second = await started(r.token);
    expect(stripe.verifications.get(first.sessionId)!.status).toBe('canceled');
    const { rows } = await t.pool.query(`select status from age_checks where id = $1`, [first.checkId]);
    expect(rows[0]!.status).toBe('expired');
    expect((await state(r.token)).checkId).toBe(second.checkId);
  });

  it('doesn’t start another while Stripe is still checking, and notices a check that passed meanwhile', async () => {
    const r = await person();
    const check = await started(r.token);
    stripe.finishVerification(check.sessionId, { status: 'processing' });
    const busy = await start(r.token);
    expect(busy.statusCode).toBe(409);
    expect(busy.json().error.code).toBe('check_processing');

    stripe.finishVerification(check.sessionId, { status: 'verified', dob: stripeDob(40) });
    const done = await start(r.token);
    expect(done.statusCode).toBe(409);
    expect(done.json().error.code).toBe('already_verified');
    expect((await state(r.token)).me.user.ageStatus).toBe('verified');
  });

  it('finishes from Stripe’s webhook too, without the app asking', async () => {
    const r = await person();
    const check = await started(r.token);
    stripe.finishVerification(check.sessionId, { status: 'verified', dob: stripeDob(27) });
    const payload = JSON.stringify({
      id: `evt_identity_${check.sessionId}`,
      type: 'identity.verification_session.verified',
      data: { object: { id: check.sessionId, object: 'identity.verification_session' } },
    });
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/webhooks/stripe',
      payload,
      headers: { 'content-type': 'application/json', 'stripe-signature': signStripePayload(payload, WEBHOOK_SECRET) },
    });
    expect(res.statusCode).toBe(200);
    const { rows } = await t.pool.query(`select age_verified_at from users where id = $1`, [r.me.user.id]);
    expect(rows[0]!.age_verified_at).not.toBeNull();
  });

  it('says so when Stripe can’t be reached to start a check', async () => {
    const r = await person();
    stripe.failures.push({ match: /POST \/v1\/identity\/verification_sessions$/, status: 500, times: 1 });
    const res = await start(r.token);
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('age_provider_unavailable');
    const s = await state(r.token);
    expect(s.status).toBe('error');
    expect((await start(r.token)).statusCode).toBe(200);
  });

  it('has no self-declaration route', async () => {
    const r = await person();
    const check = await started(r.token);
    const res = await t.app.inject({
      method: 'POST',
      url: `/v1/age/checks/${check.checkId}/development-confirm`,
      headers: auth(r.token),
      payload: { confirmation: AGE_CONFIRMATION_PHRASE },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('age check with a Stripe key that can’t read results', () => {
  const stripe = new FakeStripe();
  let t: TestContext;
  beforeAll(async () => {
    await stripe.start();
    t = await createTestContext({
      ageAssuranceProvider: 'stripe_identity',
      ageIdentity: { key: FAKE_SECRET_KEY, apiBase: stripe.url, testMode: true },
    });
  });
  afterAll(async () => {
    await t.close();
    await stripe.stop();
  });

  it('leaves the check open and says why, instead of passing or failing it', async () => {
    const r = await register(t);
    await verifyEmail(t, r.token, r.email);
    const check = json<AgeCheckStartDto>(await t.app.inject({ method: 'POST', url: '/v1/age/checks', headers: auth(r.token) }));
    const { rows } = await t.pool.query<{ ref: string }>(`select provider_reference as ref from age_checks where id = $1`, [check.checkId]);
    stripe.finishVerification(rows[0]!.ref, { status: 'verified', dob: stripeDob(30) });
    const res = await t.app.inject({ method: 'GET', url: '/v1/age/checks/latest', headers: auth(r.token) });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('age_provider_setup');
    expect(res.json().error.message).toMatch(/not with your ID/);
    const after = await t.pool.query(`select status from age_checks where id = $1`, [check.checkId]);
    expect(after.rows[0]!.status).toBe('pending');
    const me = json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(r.token) }));
    expect(me.user.ageStatus).toBe('pending');
  });
});
