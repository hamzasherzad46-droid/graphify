import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ConversationSummaryDto, MeDto } from '@undo/shared';
import { auth, createPerson, createTestContext, json, makeMatch, openSocket, type TestContext } from './helpers';

let t: TestContext;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

const where = { city: 'Exportbury', location: { lat: 55, lng: -3 } };

describe('data export', () => {
  it('includes the person’s own data and nothing secret', async () => {
    const a = await createPerson(t, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'] });
    const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
    const m = await makeMatch(t, a, b);
    await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${m.conversationId}/messages`,
      headers: auth(a.token),
      payload: { clientId: randomUUID(), body: 'exported message' },
    });
    const res = await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(a.token) });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment/);
    const data = res.json() as Record<string, unknown> & { account: { email: string }; messagesSent: Array<{ body: string }> };
    expect(data.account.email).toBe(a.email);
    expect(data.messagesSent.map((x) => x.body)).toEqual(['exported message']);
    expect(data).toHaveProperty('swipes');
    expect(data).toHaveProperty('ageChecks');
    expect(res.body).not.toMatch(/password_hash|token_hash|argon2/);
  });
});

describe('account deletion', () => {
  it('needs the password, then removes the account, photos and conversations', async () => {
    const a = await createPerson(t, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'] });
    const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
    const m = await makeMatch(t, a, b);
    const me = json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(a.token) }));
    const photoUrl = me.photos[0]!.url.replace('http://localhost:4000', t.baseUrl);
    expect((await fetch(photoUrl)).status).toBe(200);

    const wrong = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(a.token), payload: { password: 'not my password' } });
    expect(wrong.statusCode).toBe(401);

    const sockB = await openSocket(t, b.token);
    const res = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(a.token), payload: { password: a.password } });
    expect(res.statusCode).toBe(204);
    expect((await sockB.waitFor('match.removed')).matchId).toBe(m.matchId);
    sockB.close();

    for (const table of ['users', 'profiles', 'photos', 'sessions', 'swipes']) {
      const col = table === 'users' ? 'id' : table === 'swipes' ? 'actor_id' : 'user_id';
      const { rows } = await t.pool.query(`select count(*)::int as n from ${table} where ${col} = $1`, [a.userId]);
      expect(rows[0].n, table).toBe(0);
    }
    expect((await fetch(photoUrl)).status).toBe(404);
    const convos = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(b.token) }));
    expect(convos).toHaveLength(0);
    const { rows } = await t.pool.query(`select count(*)::int as n from audit_log where action = 'account.deleted' and actor_id = $1`, [
      a.userId,
    ]);
    expect(rows[0].n).toBe(1);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(a.token) })).statusCode).toBe(401);
  });
});
