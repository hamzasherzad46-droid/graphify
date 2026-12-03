import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody, MeDto, SessionDto } from '@undo/shared';
import { auth, codeFromMail, createTestContext, dobForAge, json, register, uniqueEmail, type TestContext } from './helpers';

let t: TestContext;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

describe('registration', () => {
  it('creates an account, stores an Argon2id hash and emails a verification code', async () => {
    const r = await register(t);
    expect(r.me.nextStep).toBe('verify_email');
    expect(r.me.user.emailVerified).toBe(false);
    expect(r.me.user.ageStatus).toBe('unverified');
    expect(r.me.user.age).toBe(28);
    const { rows } = await t.pool.query(`select password_hash from users where email = $1`, [r.email]);
    expect(rows[0].password_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(codeFromMail(t, r.email)).toMatch(/^\d{6}$/);
  });

  it('refuses people under 18 and stores nothing about them', async () => {
    const email = uniqueEmail('young');
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email, password: 'a long enough password', dateOfBirth: dobForAge(17), acceptTerms: true },
    });
    expect(res.statusCode).toBe(403);
    expect(json<ApiErrorBody>(res).error.code).toBe('underage');
    const { rows } = await t.pool.query(`select 1 from users where email = $1`, [email]);
    expect(rows).toHaveLength(0);
  });

  it('accepts someone whose 18th birthday is today', async () => {
    const r = await register(t, { dateOfBirth: dobForAge(18) });
    expect(r.me.user.age).toBe(18);
  });

  it('returns field errors for invalid input', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email: 'not-an-email', password: 'short', dateOfBirth: '2001-02-30', acceptTerms: false },
    });
    expect(res.statusCode).toBe(400);
    const body = json<ApiErrorBody>(res);
    expect(body.error.code).toBe('validation_error');
    expect(Object.keys(body.error.fields ?? {}).sort()).toEqual(['acceptTerms', 'dateOfBirth', 'email', 'password']);
  });

  it('rejects a duplicate email regardless of case', async () => {
    const r = await register(t);
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email: r.email.toUpperCase(), password: 'another long password', dateOfBirth: dobForAge(30), acceptTerms: true },
    });
    expect(res.statusCode).toBe(409);
    expect(json<ApiErrorBody>(res).error.code).toBe('email_taken');
  });
});

describe('email verification', () => {
  it('verifies with the emailed code and moves on to the age check', async () => {
    const r = await register(t);
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/email/verify',
      headers: auth(r.token),
      payload: { code: codeFromMail(t, r.email) },
    });
    expect(res.statusCode).toBe(200);
    const me = json<MeDto>(res);
    expect(me.user.emailVerified).toBe(true);
    expect(me.nextStep).toBe('age_check');
  });

  it('locks the code after five wrong attempts', async () => {
    const r = await register(t);
    const real = codeFromMail(t, r.email);
    const wrong = real === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const res = await t.app.inject({ method: 'POST', url: '/v1/auth/email/verify', headers: auth(r.token), payload: { code: wrong } });
      expect(res.statusCode).toBe(400);
    }
    const res = await t.app.inject({ method: 'POST', url: '/v1/auth/email/verify', headers: auth(r.token), payload: { code: real } });
    expect(res.statusCode).toBe(400);
    expect(json<ApiErrorBody>(res).error.code).toBe('code_locked');
  });

  it('throttles resending to once a minute', async () => {
    const r = await register(t);
    const res = await t.app.inject({ method: 'POST', url: '/v1/auth/email/resend', headers: auth(r.token) });
    expect(res.statusCode).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('blocks member features until email and age are verified', async () => {
    const r = await register(t);
    const res = await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(r.token) });
    expect(res.statusCode).toBe(403);
    expect(json<ApiErrorBody>(res).error.code).toBe('email_not_verified');
  });
});

describe('sign in and sessions', () => {
  it('signs in with the right password only', async () => {
    const r = await register(t);
    const bad = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: r.email, password: 'wrong password!!' } });
    expect(bad.statusCode).toBe(401);
    const unknown = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: uniqueEmail('ghost'), password: 'whatever password' },
    });
    expect(unknown.statusCode).toBe(401);
    expect(json<ApiErrorBody>(unknown).error.message).toBe(json<ApiErrorBody>(bad).error.message);
    const ok = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: r.email, password: r.password } });
    expect(ok.statusCode).toBe(200);
    expect(json<SessionDto>(ok).token).not.toBe(r.token);
  });

  it('stores only a hash of the session token', async () => {
    const r = await register(t);
    const { rows } = await t.pool.query(`select token_hash from sessions s join users u on u.id = s.user_id where u.email = $1`, [r.email]);
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash.toString('utf8')).not.toContain(r.token);
  });

  it('logs out one session, or all of them', async () => {
    const r = await register(t);
    const second = json<SessionDto>(
      await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: r.email, password: r.password } }),
    ).token;
    expect((await t.app.inject({ method: 'POST', url: '/v1/auth/logout', headers: auth(r.token) })).statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(r.token) })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(second) })).statusCode).toBe(200);
    expect((await t.app.inject({ method: 'POST', url: '/v1/auth/logout-all', headers: auth(second) })).statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(second) })).statusCode).toBe(401);
  });

  it('rejects malformed and unknown tokens', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/v1/me' })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: 'Bearer nope' } })).statusCode).toBe(401);
    expect(
      (await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth('A'.repeat(43)) })).statusCode,
    ).toBe(401);
  });
});

describe('password reset', () => {
  it('answers the same way whether or not the account exists', async () => {
    const r = await register(t);
    const known = await t.app.inject({ method: 'POST', url: '/v1/auth/password/forgot', payload: { email: r.email } });
    const unknown = await t.app.inject({ method: 'POST', url: '/v1/auth/password/forgot', payload: { email: uniqueEmail('nobody') } });
    expect(known.statusCode).toBe(202);
    expect(unknown.statusCode).toBe(202);
    expect(known.body).toBe(unknown.body);
  });

  it('resets the password with the emailed code and signs out everywhere', async () => {
    const r = await register(t);
    await t.app.inject({ method: 'POST', url: '/v1/auth/password/forgot', payload: { email: r.email } });
    const code = codeFromMail(t, r.email);
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/password/reset',
      payload: { email: r.email, code, newPassword: 'a brand new long password' },
    });
    expect(res.statusCode).toBe(200);
    expect(t.mailer.lastTo(r.email)?.subject).toMatch(/password was changed/);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(r.token) })).statusCode).toBe(401);
    const old = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: r.email, password: r.password } });
    expect(old.statusCode).toBe(401);
    const fresh = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: r.email, password: 'a brand new long password' },
    });
    expect(fresh.statusCode).toBe(200);
    // The code is single-use.
    const again = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/password/reset',
      payload: { email: r.email, code, newPassword: 'yet another long password' },
    });
    expect(again.statusCode).toBe(400);
  });
});

describe('rate limiting', () => {
  it('limits repeated sign-in attempts for one email from one address', async () => {
    const strict = await createTestContext({ rateLimitScale: 1 });
    try {
      const r = await register(strict);
      const statuses: number[] = [];
      for (let i = 0; i < 11; i++) {
        const res = await strict.app.inject({
          method: 'POST',
          url: '/v1/auth/login',
          payload: { email: r.email, password: 'wrong password!!' },
        });
        statuses.push(res.statusCode);
      }
      expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
      expect(statuses[10]).toBe(429);
    } finally {
      await strict.close();
    }
  });
});
