import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ConversationSummaryDto, SwipeResultDto } from '@undo/shared';
import { auth, createPerson, createTestContext, discover, json, makeMatch, openSocket, swipe, type PersonOptions, type TestContext } from './helpers';

let t: TestContext;
let n = 0;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

function pair(): [PersonOptions, PersonOptions] {
  n += 1;
  const where = { city: `Matchtown ${n}`, location: { lat: -50 + n * 3, lng: 20 } };
  return [
    { ...where, gender: 'woman', seekGenders: ['man'] },
    { ...where, gender: 'man', seekGenders: ['woman'] },
  ];
}

describe('matching', () => {
  it('creates a match and a conversation when both people like each other', async () => {
    const [ao, bo] = pair();
    const a = await createPerson(t, { ...ao, name: 'Ava' });
    const b = await createPerson(t, { ...bo, name: 'Ben' });
    const first = json<SwipeResultDto>(await swipe(t, a, b, 'like'));
    expect(first).toEqual({ matched: false, match: null });
    const sockA = await openSocket(t, a.token);
    const second = json<SwipeResultDto>(await swipe(t, b, a, 'like'));
    expect(second.matched).toBe(true);
    expect(second.match?.other.displayName).toBe('Ava');
    const event = await sockA.waitFor('match.created');
    expect(event.match.other.displayName).toBe('Ben');
    expect(event.match.conversationId).toBe(second.match?.conversationId);
    sockA.close();
    const convos = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(a.token) }));
    expect(convos.map((c) => c.conversationId)).toEqual([second.match?.conversationId]);
    // Matched people leave each other's decks.
    expect((await discover(t, a)).cards.map((c) => c.userId)).not.toContain(b.userId);
  });

  it('creates exactly one match when both like at the same moment', async () => {
    for (let i = 0; i < 5; i++) {
      const [ao, bo] = pair();
      const a = await createPerson(t, ao);
      const b = await createPerson(t, bo);
      const [ra, rb] = await Promise.all([swipe(t, a, b, 'like'), swipe(t, b, a, 'like')]);
      const results = [json<SwipeResultDto>(ra), json<SwipeResultDto>(rb)];
      expect(results.filter((r) => r.matched)).toHaveLength(1);
      const { rows } = await t.pool.query(
        `select count(*)::int as n from matches where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)`,
        [a.userId, b.userId],
      );
      expect(rows[0].n).toBe(1);
    }
  });

  it('refuses likes for people outside your filters', async () => {
    const [ao] = pair();
    const a = await createPerson(t, ao);
    const sameGender = await createPerson(t, ao);
    const res = await swipe(t, a, sameGender, 'like');
    expect(res.statusCode).toBe(404);
    const { rows } = await t.pool.query(`select 1 from swipes where actor_id = $1`, [a.userId]);
    expect(rows).toHaveLength(0);
  });

  it('a pass never creates a match', async () => {
    const [ao, bo] = pair();
    const a = await createPerson(t, ao);
    const b = await createPerson(t, bo);
    await swipe(t, a, b, 'pass');
    const res = await swipe(t, b, a, 'like');
    expect(res.statusCode).toBe(404); // a passed on b recently, so b can no longer see or like a
  });

  it('unmatching removes the conversation for both and stops them meeting again', async () => {
    const [ao, bo] = pair();
    const a = await createPerson(t, ao);
    const b = await createPerson(t, bo);
    const match = await makeMatch(t, a, b);
    await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${match.conversationId}/messages`,
      headers: auth(a.token),
      payload: { clientId: crypto.randomUUID(), body: 'Hello!' },
    });
    const sockB = await openSocket(t, b.token);
    const res = await t.app.inject({ method: 'DELETE', url: `/v1/matches/${match.matchId}`, headers: auth(a.token) });
    expect(res.statusCode).toBe(204);
    const removed = await sockB.waitFor('match.removed');
    expect(removed).toEqual({ type: 'match.removed', matchId: match.matchId, conversationId: match.conversationId });
    sockB.close();
    const convos = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(b.token) }));
    expect(convos).toHaveLength(0);
    const { rows } = await t.pool.query(`select count(*)::int as n from messages where conversation_id = $1`, [match.conversationId]);
    expect(rows[0].n).toBe(0);
    expect((await discover(t, a)).cards.map((c) => c.userId)).not.toContain(b.userId);
    expect((await discover(t, b)).cards.map((c) => c.userId)).not.toContain(a.userId);
    const third = await t.app.inject({ method: 'DELETE', url: `/v1/matches/${match.matchId}`, headers: auth(b.token) });
    expect(third.statusCode).toBe(404);
  });

  it('only the two people in a match can unmatch it', async () => {
    const [ao, bo] = pair();
    const a = await createPerson(t, ao);
    const b = await createPerson(t, bo);
    const outsider = await createPerson(t, ao);
    const match = await makeMatch(t, a, b);
    const res = await t.app.inject({ method: 'DELETE', url: `/v1/matches/${match.matchId}`, headers: auth(outsider.token) });
    expect(res.statusCode).toBe(404);
  });
});
