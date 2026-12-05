import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody, ConnectionsDto, ConnectResultDto, MeDto, MutualsResponseDto } from '@undo/shared';
import { auth, createPerson, createTestContext, json, swipe, type Person, type PersonOptions, type TestContext } from './helpers';

let t: TestContext;
let cityCounter = 0;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

function city(): PersonOptions {
  cityCounter += 1;
  return { city: `Mutualton ${cityCounter}`, location: { lat: -40 + cityCounter * 4, lng: 30 } };
}
const woman = (o: PersonOptions = {}) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...o });
const man = (o: PersonOptions = {}) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

async function connections(ctx: TestContext, p: Person) {
  const res = await ctx.app.inject({ method: 'GET', url: '/v1/connections', headers: auth(p.token) });
  expect(res.statusCode).toBe(200);
  return json<ConnectionsDto>(res);
}
function request(ctx: TestContext, p: Person, code: string) {
  return ctx.app.inject({ method: 'POST', url: '/v1/connections', headers: auth(p.token), payload: { code } });
}
function accept(ctx: TestContext, p: Person, other: Person) {
  return ctx.app.inject({ method: 'POST', url: `/v1/connections/${other.userId}/accept`, headers: auth(p.token) });
}
function remove(ctx: TestContext, p: Person, other: Person) {
  return ctx.app.inject({ method: 'DELETE', url: `/v1/connections/${other.userId}`, headers: auth(p.token) });
}
async function connect(ctx: TestContext, a: Person, b: Person) {
  const { code } = await connections(ctx, b);
  expect((await request(ctx, a, code)).statusCode).toBe(200);
  expect((await accept(ctx, b, a)).statusCode).toBe(200);
}
async function mutuals(ctx: TestContext, p: Person) {
  const res = await ctx.app.inject({ method: 'GET', url: '/v1/mutuals', headers: auth(p.token) });
  expect(res.statusCode).toBe(200);
  return json<MutualsResponseDto>(res);
}
const block = (p: Person, other: Person) =>
  t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(p.token), payload: { userId: other.userId } });

describe('connect codes', () => {
  it('gives each member a stable, readable code and a link', async () => {
    const a = await createPerson(t, woman(city()));
    const first = await connections(t, a);
    expect(first.code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(first.link).toBe(`http://localhost:4000/connect/${first.code.replace('-', '')}`);
    expect((await connections(t, a)).code).toBe(first.code);
    expect(first).toMatchObject({ connections: [], incoming: [], outgoing: [] });
  });

  it('resetting the code stops the old one from working', async () => {
    const a = await createPerson(t, woman(city()));
    const b = await createPerson(t, man(city()));
    const old = (await connections(t, a)).code;
    const res = await t.app.inject({ method: 'POST', url: '/v1/connections/code/reset', headers: auth(a.token) });
    const fresh = json<{ code: string }>(res).code;
    expect(fresh).not.toBe(old);
    expect((await request(t, b, old)).statusCode).toBe(404);
    expect((await request(t, b, fresh)).statusCode).toBe(200);
  });

  it('accepts codes typed loosely, and refuses your own, unknown and malformed ones', async () => {
    const a = await createPerson(t, woman(city()));
    const b = await createPerson(t, man(city()));
    const code = (await connections(t, a)).code;
    const loose = ` ${code.toLowerCase().replace('-', ' ')} `;
    expect((await request(t, b, loose)).statusCode).toBe(200);

    const own = await request(t, a, code);
    expect(own.statusCode).toBe(400);
    expect(json<ApiErrorBody>(own).error.code).toBe('own_code');

    const unknown = await request(t, b, 'ZZZZ-ZZZZ');
    expect(unknown.statusCode).toBe(404);
    expect(json<ApiErrorBody>(unknown).error.message).toMatch(/Nobody has that code/);

    const malformed = await request(t, b, 'ABC');
    expect(malformed.statusCode).toBe(400);
    expect(JSON.stringify(json(malformed))).toMatch(/8-character code/);
  });
});

describe('connection requests', () => {
  it('a request waits for the other person, then both see the connection', async () => {
    const a = await createPerson(t, woman({ ...city(), name: 'Ana' }));
    const b = await createPerson(t, man({ ...city(), name: 'Ben' }));
    const res = json<ConnectResultDto>(await request(t, a, (await connections(t, b)).code));
    expect(res.status).toBe('requested');
    expect(res.person).toMatchObject({ userId: b.userId, displayName: 'Ben' });
    expect(res.person.thumbUrl).toMatch(/\/v1\/media\//);

    expect((await connections(t, a)).outgoing.map((p) => p.userId)).toEqual([b.userId]);
    expect((await connections(t, b)).incoming.map((p) => p.displayName)).toEqual(['Ana']);
    // Sending again is harmless.
    expect(json<ConnectResultDto>(await request(t, a, (await connections(t, b)).code)).status).toBe('requested');
    // Only the person asked can accept.
    expect((await accept(t, a, b)).statusCode).toBe(404);

    expect((await accept(t, b, a)).statusCode).toBe(200);
    const forA = await connections(t, a);
    const forB = await connections(t, b);
    expect(forA.connections.map((p) => p.userId)).toEqual([b.userId]);
    expect(forB.connections.map((p) => p.userId)).toEqual([a.userId]);
    expect(forA.outgoing).toEqual([]);
    expect(forB.incoming).toEqual([]);

    const again = await request(t, a, forB.code);
    expect(again.statusCode).toBe(409);
    expect(json<ApiErrorBody>(again).error.code).toBe('already_connected');
  });

  it('entering the code of someone who already asked you connects straight away', async () => {
    const a = await createPerson(t, woman(city()));
    const b = await createPerson(t, man(city()));
    await request(t, a, (await connections(t, b)).code);
    const res = json<ConnectResultDto>(await request(t, b, (await connections(t, a)).code));
    expect(res.status).toBe('connected');
    expect((await connections(t, a)).connections).toHaveLength(1);
  });

  it('declining, cancelling and removing all end it for both people', async () => {
    const a = await createPerson(t, woman(city()));
    const b = await createPerson(t, man(city()));
    const c = await createPerson(t, man(city()));
    await request(t, a, (await connections(t, b)).code);
    expect((await remove(t, b, a)).statusCode).toBe(204); // decline
    expect((await connections(t, a)).outgoing).toEqual([]);

    await request(t, a, (await connections(t, c)).code);
    expect((await remove(t, a, c)).statusCode).toBe(204); // cancel
    expect((await connections(t, c)).incoming).toEqual([]);

    await connect(t, a, b);
    expect((await remove(t, b, a)).statusCode).toBe(204); // remove
    expect((await connections(t, a)).connections).toEqual([]);
    expect((await remove(t, b, a)).statusCode).toBe(204); // idempotent
  });

  it('blocks hide codes both ways and end existing connections', async () => {
    const a = await createPerson(t, woman(city()));
    const b = await createPerson(t, man(city()));
    const c = await createPerson(t, man(city()));
    await block(b, a);
    // Indistinguishable from a wrong code, so a block is not revealed.
    expect((await request(t, a, (await connections(t, b)).code)).statusCode).toBe(404);
    expect((await request(t, b, (await connections(t, a)).code)).statusCode).toBe(404);

    await connect(t, a, c);
    await block(a, c);
    expect((await connections(t, a)).connections).toEqual([]);
    expect((await connections(t, c)).connections).toEqual([]);
  });

  it('demo accounts accept straight away on a test copy with demo like-back', async () => {
    const demo = await createTestContext({ demoAccountsLikeBack: true });
    try {
      const a = await createPerson(demo, woman(city()));
      const d = await createPerson(demo, man(city()));
      await demo.pool.query(`update users set email = $2 where id = $1`, [d.userId, `demo90.dan.${Date.now()}@undo.test`]);
      const res = json<ConnectResultDto>(await request(demo, a, (await connections(demo, d)).code));
      expect(res.status).toBe('connected');
      // An ordinary member still has to accept.
      const other = await createPerson(demo, man(city()));
      expect(json<ConnectResultDto>(await request(demo, a, (await connections(demo, other)).code)).status).toBe('requested');
    } finally {
      await demo.close();
    }
  });
});

describe('mutuals discovery', () => {
  it('shows friends of friends with the shared connection, never your own connections', async () => {
    const c = city();
    const me = await createPerson(t, woman({ ...c, name: 'Mia' }));
    const priya = await createPerson(t, woman({ ...c, name: 'Priya', seekGenders: ['woman'] }));
    const tom = await createPerson(t, man({ ...c, name: 'Tom' }));
    await connect(t, me, priya);
    await connect(t, priya, tom);

    const res = await mutuals(t, me);
    expect(res.connectionCount).toBe(1);
    expect(res.cards.map((x) => x.userId)).toEqual([tom.userId]);
    expect(res.cards[0]).toMatchObject({ mutualCount: 1, mutualNames: ['Priya'] });
    expect(res.cards[0]!.reasons[0]).toBe('1 mutual connection: Priya');
    expect(res.explanation).toMatch(/likes stay private/);

    // Tom sees Mia through Priya too.
    expect((await mutuals(t, tom)).cards.map((x) => x.userId)).toEqual([me.userId]);
  });

  it('puts people with more shared connections first', async () => {
    const c = city();
    const me = await createPerson(t, woman(c));
    const f1 = await createPerson(t, woman({ ...c, name: 'Fay' }));
    const f2 = await createPerson(t, woman({ ...c, name: 'Gus' }));
    const one = await createPerson(t, man(c));
    const two = await createPerson(t, man(c));
    await connect(t, me, f1);
    await connect(t, me, f2);
    await connect(t, f1, one);
    await connect(t, f1, two);
    await connect(t, f2, two);
    const cards = (await mutuals(t, me)).cards;
    expect(cards.map((x) => x.userId)).toEqual([two.userId, one.userId]);
    expect(cards[0]).toMatchObject({ mutualCount: 2, mutualNames: ['Fay', 'Gus'] });
    expect(cards[0]!.reasons[0]).toBe('2 mutual connections: Fay and Gus');
  });

  it('respects “Show me as a mutual connection” being off', async () => {
    const c = city();
    const me = await createPerson(t, woman(c));
    const quiet = await createPerson(t, woman(c));
    const him = await createPerson(t, man(c));
    await connect(t, me, quiet);
    await connect(t, quiet, him);
    expect((await mutuals(t, me)).cards).toHaveLength(1);

    const res = await t.app.inject({ method: 'PATCH', url: '/v1/me/privacy', headers: auth(quiet.token), payload: { showAsMutual: false } });
    expect(json<MeDto>(res).privacy.showAsMutual).toBe(false);
    expect((await mutuals(t, me)).cards).toEqual([]);
  });

  it('applies the usual filters, blocks and passes', async () => {
    const c = city();
    const me = await createPerson(t, woman(c));
    const friend = await createPerson(t, woman(c));
    const wrongGender = await createPerson(t, woman({ ...c, seekGenders: ['man'] }));
    const passed = await createPerson(t, man(c));
    const blocker = await createPerson(t, man(c));
    const fine = await createPerson(t, man(c));
    await connect(t, me, friend);
    for (const p of [wrongGender, passed, blocker, fine]) await connect(t, friend, p);
    await swipe(t, me, passed, 'pass');
    await block(blocker, me);
    expect((await mutuals(t, me)).cards.map((x) => x.userId)).toEqual([fine.userId]);
  });

  it('a like in Mutuals works like any other like', async () => {
    const c = city();
    const me = await createPerson(t, woman(c));
    const friend = await createPerson(t, woman(c));
    const him = await createPerson(t, man(c));
    await connect(t, me, friend);
    await connect(t, friend, him);
    expect(json<{ matched: boolean }>(await swipe(t, him, me, 'like')).matched).toBe(false);
    expect(json<{ matched: boolean }>(await swipe(t, me, him, 'like')).matched).toBe(true);
    expect((await mutuals(t, me)).cards).toEqual([]);
  });

  it('is in the data export', async () => {
    const a = await createPerson(t, woman(city()));
    const b = await createPerson(t, man(city()));
    await connect(t, a, b);
    await connections(t, a); // creates a's own code
    const res = await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(a.token) });
    const body = json<{ connections: Array<{ other_user_id: string; status: string; you_asked: boolean }>; connectCode: unknown[] }>(res);
    expect(body.connections).toEqual([expect.objectContaining({ other_user_id: b.userId, status: 'accepted', you_asked: true })]);
    expect(body.connectCode).toHaveLength(1);
  });
});
