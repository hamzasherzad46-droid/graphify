import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CapabilitiesDto, MeDto } from '@undo/shared';
import { assignBands, recomputeBands, RANGE } from '../src/discovery/range';
import { auth, createPerson, createTestContext, discover, json, swipe, type Person, type PersonOptions, type TestContext } from './helpers';

let t: TestContext;
let place = 0;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

/** Each group of people gets its own town, so tests don't see each other's people. */
function town(): { city: string; location: { lat: number; lng: number } } {
  place += 1;
  return { city: `Rangeton ${place}`, location: { lat: -50 + place * 5, lng: 60 } };
}
const woman = (o: PersonOptions) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...o });
const man = (o: PersonOptions) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

async function setBand(p: Person, band: number) {
  await t.pool.query(
    `insert into discovery_stats (user_id, impressions, likes, expected_likes, score, band) values ($1, 30, 10, 10, 1, $2)
     on conflict (user_id) do update set band = excluded.band`,
    [p.userId, band],
  );
}
async function ageProfile(p: Person) {
  await t.pool.query(`update profiles set created_at = now() - interval '30 days' where user_id = $1`, [p.userId]);
}
async function seen(p: Person, mode: 'compatibility' | 'random' = 'compatibility') {
  return (await discover(t, p, mode)).cards.map((c) => c.userId);
}
function setRange(enabled: boolean) {
  t.deps.config.discoveryRange.enabled = enabled;
}

describe('band calculation', () => {
  const stats = (userId: string, impressions: number, likes: number, expectedLikes: number) => ({
    userId,
    impressions,
    likes,
    expectedLikes,
  });

  it('keeps everyone in the middle band until enough people have history', () => {
    const r = assignBands([stats('a', 30, 30, 10), stats('b', 30, 0, 10)], 3);
    expect(r.map((x) => x.band)).toEqual([5, 5]);
    expect(r[0]!.score).toBeGreaterThan(r[1]!.score!);
  });

  it('gives no band of their own to people with too little history', () => {
    const r = assignBands([stats('new', RANGE.minImpressions - 1, 19, 5), stats('a', 30, 10, 10), stats('b', 30, 5, 10)], 2);
    expect(r[0]).toMatchObject({ score: null, band: 5 });
  });

  it('spreads people with history across ten bands by score', () => {
    const people = Array.from({ length: 10 }, (_, i) => stats(`p${i}`, 40, i * 3, 15));
    const r = assignBands(people, 10);
    expect(r.map((x) => x.band)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('counts likes from selective people for more than likes from people who like everyone', () => {
    // Same likes and impressions; B's likers rarely like anyone, so B was expected fewer likes.
    const [a, b] = assignBands([stats('a', 20, 10, 10), stats('b', 20, 10, 5)], 2);
    expect(b!.score!).toBeGreaterThan(a!.score!);
    expect(b!.band).toBeGreaterThan(a!.band);
  });

  it('puts equal scores in the same band', () => {
    const r = assignBands([stats('a', 30, 5, 10), stats('b', 30, 5, 10), stats('c', 30, 20, 10), stats('d', 30, 1, 10)], 4);
    expect(r[0]!.band).toBe(r[1]!.band);
  });

  it('pulls small samples towards the median', () => {
    const r = assignBands(
      [stats('few', 20, 20, 10), stats('many', 200, 200, 100), stats('mid1', 30, 10, 15), stats('mid2', 30, 12, 15)],
      2,
    );
    // Same like ratio, above the median, but more evidence moves "many" further from it.
    expect(r[1]!.score!).toBeGreaterThan(r[0]!.score!);
  });
});

describe('recalculating bands from likes and passes', () => {
  it('scores people from the last 90 days of decisions and clears rows nobody needs', async () => {
    const insertUser = async (n: number) =>
      (
        await t.pool.query<{ id: string }>(
          `insert into users (email, password_hash, date_of_birth, terms_version, privacy_version)
           values ($1, 'x', '1990-01-01', 't', 't') returning id`,
          [`decider${n}.${place}@example.com`],
        )
      ).rows[0]!.id;
    const liked = await insertUser(1000);
    const passed = await insertUser(1001);
    const deciders: string[] = [];
    for (let i = 0; i < 25; i++) deciders.push(await insertUser(i));
    for (const d of deciders) {
      await t.pool.query(`insert into swipes (actor_id, target_id, action) values ($1, $2, 'like'), ($1, $3, 'pass')`, [d, liked, passed]);
    }
    // Old decisions are forgotten.
    await t.pool.query(`update swipes set created_at = now() - interval '91 days' where actor_id = $1`, [deciders[0]]);
    // Someone with a stale row and no decisions any more.
    await t.pool.query(`insert into discovery_stats (user_id, band) values ($1, 9)`, [deciders[1]]);

    const run = await recomputeBands(t.pool, 2);
    expect(run).toEqual({ ran: true, banded: 2 });
    const { rows } = await t.pool.query(
      `select user_id, impressions, likes, round(expected_likes::numeric, 2)::float8 as expected, band
         from discovery_stats where user_id = any($1::uuid[]) order by band`,
      [[liked, passed, deciders[1]]],
    );
    expect(rows).toEqual([
      { user_id: passed, impressions: 24, likes: 0, expected: 12, band: 1 },
      { user_id: liked, impressions: 24, likes: 24, expected: 12, band: 6 },
    ]);
  });
});

describe('the discovery range in Discover', () => {
  it('shows my band and below, everyone new, and a stable share of the band above', async () => {
    const where = town();
    const viewer = await createPerson(t, woman(where));
    const high = await createPerson(t, man({ ...where, name: 'High' }));
    const low = await createPerson(t, man({ ...where, name: 'Low' }));
    const newcomer = await createPerson(t, man({ ...where, name: 'New' }));
    const above = await createPerson(t, man({ ...where, name: 'Above' }));
    await setBand(viewer, 5);
    await setBand(high, 8);
    await setBand(low, 3);
    await setBand(newcomer, 8);
    await setBand(above, 6);
    for (const p of [viewer, high, low, above]) await ageProfile(p);

    setRange(false);
    expect(new Set(await seen(viewer))).toEqual(new Set([high.userId, low.userId, newcomer.userId, above.userId]));

    setRange(true);
    try {
      const { rows } = await t.pool.query<{ shown: boolean }>(
        `select (hashtext($1::text || $2::text || current_date::text) & 2147483647) % 100 < $3 as shown`,
        [viewer.userId, above.userId, RANGE.abovePercent],
      );
      const expected = [low.userId, newcomer.userId, ...(rows[0]!.shown ? [above.userId] : [])];
      expect(new Set(await seen(viewer))).toEqual(new Set(expected));
      expect(new Set(await seen(viewer, 'random'))).toEqual(new Set(expected));

      // Someone in a higher band still sees people in lower ones.
      expect(await seen(high)).toContain(viewer.userId);

      // The range limits who is shown, not who can be liked (for example someone met through Mutuals).
      expect((await swipe(t, viewer, high, 'like')).statusCode).toBe(200);

      const explanation = (await discover(t, viewer)).explanation;
      expect(explanation).toMatch(/private discovery range/);
    } finally {
      setRange(false);
    }
  });

  it('applies to the wheel too', async () => {
    const where = town();
    const viewer = await createPerson(t, woman(where));
    const high = await createPerson(t, man({ ...where, name: 'High' }));
    await setBand(viewer, 2);
    await setBand(high, 9);
    await ageProfile(high);
    setRange(true);
    try {
      const res = await t.app.inject({ method: 'POST', url: '/v1/wheel/spins', headers: auth(viewer.token), payload: { mode: 'random' } });
      expect(res.statusCode).toBe(200);
      expect(res.json().spin).toBeNull();
      expect(res.json().allowance.used).toBe(0);
    } finally {
      setRange(false);
    }
  });

  it('is reported in capabilities and included in the data export', async () => {
    const p = await createPerson(t, woman(town()));
    setRange(true);
    try {
      const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
      expect(caps.features.discoveryRange).toBe(true);
      expect(caps.features.sensitiveFilters).toBe(false);
    } finally {
      setRange(false);
    }
    const before = (await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(p.token) })).json();
    expect(before.discoveryRange.held).toMatchObject({ band: 5 });
    await setBand(p, 7);
    const after = (await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(p.token) })).json();
    expect(after.discoveryRange).toMatchObject({ switchedOn: false, held: { band: 7, impressions: 30 } });
  });
});

describe('more discovery preferences', () => {
  async function setPrefs(p: Person, extra: Record<string, unknown>) {
    const res = await t.app.inject({
      method: 'PUT',
      url: '/v1/me/preferences',
      headers: auth(p.token),
      payload: { seekGenders: ['man'], ageMin: 18, ageMax: 99, maxDistanceKm: 50, ...extra },
    });
    expect(res.statusCode).toBe(200);
    return json<MeDto>(res);
  }

  it('can ask for a shared language, which then applies both ways', async () => {
    const where = town();
    const viewer = await createPerson(t, woman({ ...where, languages: ['en'] }));
    const french = await createPerson(t, man({ ...where, languages: ['fr'] }));
    const both = await createPerson(t, man({ ...where, languages: ['fr', 'en'] }));
    expect(new Set(await seen(viewer))).toEqual(new Set([french.userId, both.userId]));

    const me = await setPrefs(viewer, { sharedLanguageOnly: true });
    expect(me.preferences).toMatchObject({ sharedLanguageOnly: true, relationshipGoals: [] });
    expect(await seen(viewer)).toEqual([both.userId]);
    expect(await seen(french)).not.toContain(viewer.userId);
    expect(await seen(both)).toContain(viewer.userId);

    // Leaving the field out (as onboarding does) keeps the saved value.
    expect((await setPrefs(viewer, {})).preferences?.sharedLanguageOnly).toBe(true);
  });

  it('can ask for relationship goals; people who haven’t said are still shown', async () => {
    const where = town();
    const viewer = await createPerson(t, woman({ ...where, relationshipGoal: 'long_term' }));
    const shortTerm = await createPerson(t, man({ ...where, relationshipGoal: 'short_term' }));
    const longTerm = await createPerson(t, man({ ...where, relationshipGoal: 'long_term' }));
    // Only people open to friendship can leave the goal out.
    const unsaid = await createPerson(t, man({ ...where, intent: 'both', relationshipGoal: null }));

    await setPrefs(viewer, { relationshipGoals: ['long_term', 'open'] });
    expect(new Set(await seen(viewer))).toEqual(new Set([longTerm.userId, unsaid.userId]));
    expect(await seen(shortTerm)).not.toContain(viewer.userId);

    // Choosing every goal is the same as no preference.
    const me = await setPrefs(viewer, { relationshipGoals: ['long_term', 'short_term', 'open', 'figuring_out'] });
    expect(me.preferences?.relationshipGoals).toEqual([]);
    expect(await seen(viewer)).toContain(shortTerm.userId);
  });

  it('rejects unknown goals', async () => {
    const p = await createPerson(t, woman(town()));
    const res = await t.app.inject({
      method: 'PUT',
      url: '/v1/me/preferences',
      headers: auth(p.token),
      payload: { seekGenders: ['man'], ageMin: 18, ageMax: 99, maxDistanceKm: 50, relationshipGoals: ['forever'] },
    });
    expect(res.statusCode).toBe(400);
  });
});
