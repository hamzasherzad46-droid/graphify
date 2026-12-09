import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody, DiscoveryResponseDto, LikesDto, PremiumStateDto, SwipeResultDto, UndoPassResultDto } from '@undo/shared';
import { auth, createPerson, createTestContext, json, register, swipe, type Person, type PersonOptions, type TestContext } from './helpers';

let place = 0;
function town(): PersonOptions {
  place += 1;
  return { city: `Likesbury ${place}`, location: { lat: 10 + place * 3, lng: -60 } };
}
const woman = (o: PersonOptions = {}) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...o });
const man = (o: PersonOptions = {}) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

describe('UNDUX: see who likes you, and undo a pass', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext();
  });
  afterAll(async () => {
    await t.close();
  });

  const get = (p: Person, url: string) => t.app.inject({ method: 'GET', url, headers: auth(p.token) });
  const post = (p: Person, url: string, payload: object = {}) => t.app.inject({ method: 'POST', url, headers: auth(p.token), payload });
  const likes = async (p: Person) => {
    const res = await get(p, '/v1/likes');
    expect(res.statusCode).toBe(200);
    return json<LikesDto>(res);
  };
  const give = (p: Person, tier: 'plus' | 'undux') =>
    t.pool.query(`insert into premium_grants (user_id, reason, expires_at, tier) values ($1, 'Test', now() + interval '1 day', $2)`, [
      p.userId,
      tier,
    ]);
  const deck = async (p: Person) =>
    json<DiscoveryResponseDto>(await get(p, '/v1/discovery?mode=random&limit=30')).cards.map((c) => c.userId);
  const byName = new Map<string, string>();
  const named = async (o: PersonOptions) => {
    const p = await createPerson(t, o);
    byName.set(p.userId, o.name!);
    return p;
  };

  it('everyone sees how many people like them; only UNDUX shows who, newest first', async () => {
    const c = town();
    const viewer = await createPerson(t, woman(c));
    const arlo = await named(man({ ...c, name: 'Arlo' }));
    const bram = await named(man({ ...c, name: 'Bram' }));
    await named(man({ ...c, name: 'Cato' }));
    expect((await swipe(t, arlo, viewer, 'like')).statusCode).toBe(200);
    await t.pool.query(`update swipes set created_at = now() - interval '2 hours' where actor_id = $1`, [arlo.userId]);
    expect((await swipe(t, bram, viewer, 'like')).statusCode).toBe(200);

    expect(await likes(viewer)).toEqual({ count: 2, unlocked: false, people: [] });
    await give(viewer, 'plus');
    expect(await likes(viewer)).toEqual({ count: 2, unlocked: false, people: [] });

    await give(viewer, 'undux');
    const l = await likes(viewer);
    expect(l.count).toBe(2);
    expect(l.unlocked).toBe(true);
    expect(l.people.map((p) => byName.get(p.userId))).toEqual(['Bram', 'Arlo']);
    expect(l.people[0]).toMatchObject({ displayName: 'Bram', reasons: ['Liked you'] });
    expect(new Date(l.people[1]!.likedAt).getTime()).toBeLessThan(new Date(l.people[0]!.likedAt).getTime());

    // Liking back from the list is an ordinary like: it's a match, and they leave the list.
    const back = await swipe(t, viewer, bram, 'like');
    expect(json<SwipeResultDto>(back).matched).toBe(true);
    expect((await likes(viewer)).people.map((p) => byName.get(p.userId))).toEqual(['Arlo']);
    // Passing removes them from the list too.
    await swipe(t, viewer, arlo, 'pass');
    expect(await likes(viewer)).toEqual({ count: 0, unlocked: true, people: [] });
  });

  it('only lists people you could still match with', async () => {
    const c = town();
    const viewer = await createPerson(t, woman(c));
    await give(viewer, 'undux');
    const blocked = await named(man({ ...c, name: 'Dace' }));
    const banned = await named(man({ ...c, name: 'Eben' }));
    const hidden = await named(man({ ...c, name: 'Fyfe' }));
    const older = await named(man({ ...c, name: 'Gale', dateOfBirth: '1970-01-01' }));
    const blocker = await named(man({ ...c, name: 'Hale' }));
    const fine = await named(man({ ...c, name: 'Ivor' }));
    for (const p of [blocked, banned, hidden, older, blocker, fine]) expect((await swipe(t, p, viewer, 'like')).statusCode).toBe(200);
    // Gale liked her, then she changed her age range so it no longer includes him.
    await t.pool.query(`update discovery_preferences set age_max = 40 where user_id = $1`, [viewer.userId]);
    await post(viewer, '/v1/blocks', { userId: blocked.userId });
    await post(blocker, '/v1/blocks', { userId: viewer.userId });
    await t.pool.query(`update users set status = 'banned' where id = $1`, [banned.userId]);
    await t.pool.query(`update profiles set visible = false where user_id = $1`, [hidden.userId]);

    const l = await likes(viewer);
    expect(l.count).toBe(1);
    expect(l.people.map((p) => byName.get(p.userId))).toEqual(['Ivor']);
    expect(l.people.map((p) => p.userId)).toEqual([fine.userId]);
  });

  it('is for people who have finished setting up', async () => {
    const { token } = await register(t);
    expect((await t.app.inject({ method: 'GET', url: '/v1/likes', headers: auth(token) })).statusCode).toBe(403);
    expect((await t.app.inject({ method: 'POST', url: '/v1/swipes/undo-pass', headers: auth(token) })).statusCode).toBe(403);
  });

  it('undoes passes from the last 24 hours, newest first, and they come back to Discover', async () => {
    const c = town();
    const viewer = await createPerson(t, woman(c));
    const jude = await named(man({ ...c, name: 'Jude' }));
    const kian = await named(man({ ...c, name: 'Kian' }));
    const liam = await named(man({ ...c, name: 'Liam' }));
    const milo = await named(man({ ...c, name: 'Milo' }));

    await swipe(t, viewer, jude, 'pass');
    await swipe(t, viewer, kian, 'pass');
    await swipe(t, viewer, liam, 'like');
    await swipe(t, viewer, milo, 'pass');
    // Jude's pass is older than a day; Milo's newer than Kian's.
    await t.pool.query(`update swipes set created_at = now() - interval '25 hours' where actor_id = $1 and target_id = $2`, [
      viewer.userId,
      jude.userId,
    ]);
    await t.pool.query(`update swipes set created_at = now() - interval '1 hour' where actor_id = $1 and target_id = $2`, [
      viewer.userId,
      kian.userId,
    ]);
    expect(await deck(viewer)).toEqual([]);

    // Not without UNDUX.
    let res = await post(viewer, '/v1/swipes/undo-pass');
    expect(res.statusCode).toBe(403);
    expect(json<ApiErrorBody>(res).error.code).toBe('undux_required');
    await give(viewer, 'plus');
    expect((await post(viewer, '/v1/swipes/undo-pass')).statusCode).toBe(403);
    await give(viewer, 'undux');

    res = await post(viewer, '/v1/swipes/undo-pass');
    expect(res.statusCode).toBe(200);
    expect(json<UndoPassResultDto>(res).person).toMatchObject({ userId: milo.userId, displayName: 'Milo' });
    expect(await deck(viewer)).toEqual([milo.userId]);

    res = await post(viewer, '/v1/swipes/undo-pass');
    expect(json<UndoPassResultDto>(res).person.userId).toBe(kian.userId);
    expect(new Set(await deck(viewer))).toEqual(new Set([milo.userId, kian.userId]));

    // Jude's pass is too old, and the like on Liam is never touched.
    res = await post(viewer, '/v1/swipes/undo-pass');
    expect(res.statusCode).toBe(404);
    expect(json<ApiErrorBody>(res).error.code).toBe('nothing_to_undo');
    const { rows } = await t.pool.query<{ target_id: string; action: string }>(
      `select target_id, action from swipes where actor_id = $1 order by target_id`,
      [viewer.userId],
    );
    expect(rows.map((r) => [r.target_id, r.action]).sort()).toEqual(
      [
        [jude.userId, 'pass'],
        [liam.userId, 'like'],
      ].sort(),
    );
  });

  it('skips people who are no longer available, and leaves those passes alone', async () => {
    const c = town();
    const viewer = await createPerson(t, woman(c));
    await give(viewer, 'undux');
    const noah = await named(man({ ...c, name: 'Noah' }));
    const otto = await named(man({ ...c, name: 'Otto' }));
    await swipe(t, viewer, noah, 'pass');
    await swipe(t, viewer, otto, 'pass');
    // Otto, the newest pass, has since blocked her.
    await post(otto, '/v1/blocks', { userId: viewer.userId });

    const res = await post(viewer, '/v1/swipes/undo-pass');
    expect(json<UndoPassResultDto>(res).person.userId).toBe(noah.userId);
    expect((await post(viewer, '/v1/swipes/undo-pass')).statusCode).toBe(404);
    const { rowCount } = await t.pool.query(`select 1 from swipes where actor_id = $1 and target_id = $2 and action = 'pass'`, [
      viewer.userId,
      otto.userId,
    ]);
    expect(rowCount).toBe(1);
  });

  it('two quick undos take back two different passes', async () => {
    const c = town();
    const viewer = await createPerson(t, woman(c));
    await give(viewer, 'undux');
    const pax = await named(man({ ...c, name: 'Pax' }));
    const rex = await named(man({ ...c, name: 'Rex' }));
    await swipe(t, viewer, pax, 'pass');
    await swipe(t, viewer, rex, 'pass');
    const [a, b] = await Promise.all([post(viewer, '/v1/swipes/undo-pass'), post(viewer, '/v1/swipes/undo-pass')]);
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    expect(new Set([json<UndoPassResultDto>(a).person.userId, json<UndoPassResultDto>(b).person.userId])).toEqual(
      new Set([pax.userId, rex.userId]),
    );
  });

  it('lists the UNDUX extras on the membership page', async () => {
    const p = await createPerson(t, woman(town()));
    const s = json<PremiumStateDto>(await get(p, '/v1/premium'));
    const undux = s.tiers.find((x) => x.tier === 'undux')!;
    expect(undux.benefits.map((b) => b.id)).toEqual(['see_likes', 'undo_pass', 'unlimited_spins']);
    expect(undux.benefits[1]!.detail).toMatch(/last 24 hours/);
  });
});
