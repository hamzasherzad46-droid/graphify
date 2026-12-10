import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody } from '@undo/shared';
import {
  auth,
  createPerson,
  createTestContext,
  discover,
  dobForAge,
  json,
  register,
  swipe,
  type Person,
  type PersonOptions,
  type TestContext,
} from './helpers';

// Every test runs in its own city so people created by other tests never appear.
let t: TestContext;
let cityCounter = 0;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

function city(): { city: string; location: { lat: number; lng: number } } {
  cityCounter += 1;
  // Cities 5 degrees of latitude apart (far beyond any distance limit).
  return { city: `Testville ${cityCounter}`, location: { lat: -60 + cityCounter * 5, lng: 10 } };
}

const woman = (o: PersonOptions = {}) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...o });
const man = (o: PersonOptions = {}) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

async function ids(p: Person, mode: 'compatibility' | 'random' = 'compatibility') {
  return (await discover(t, p, mode)).cards.map((c) => c.userId);
}

describe('discovery filters', () => {
  it('applies gender preferences in both directions', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c }));
    const match = await createPerson(t, man({ ...c }));
    const seeksMen = await createPerson(t, man({ ...c, seekGenders: ['man'] }));
    const otherWoman = await createPerson(t, woman({ ...c, seekGenders: ['woman'] }));
    const found = await ids(viewer);
    expect(found).toContain(match.userId);
    expect(found).not.toContain(seeksMen.userId);
    expect(found).not.toContain(otherWoman.userId);
  });

  it('applies age ranges in both directions', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c, dateOfBirth: dobForAge(30), ageMin: 28, ageMax: 35 }));
    const inRange = await createPerson(t, man({ ...c, dateOfBirth: dobForAge(35) }));
    const tooOld = await createPerson(t, man({ ...c, dateOfBirth: dobForAge(36) }));
    const tooYoung = await createPerson(t, man({ ...c, dateOfBirth: dobForAge(27) }));
    const wantsYounger = await createPerson(t, man({ ...c, dateOfBirth: dobForAge(32), ageMax: 29 }));
    const found = await ids(viewer);
    expect(found).toContain(inRange.userId);
    expect(found).not.toContain(tooOld.userId);
    expect(found).not.toContain(tooYoung.userId);
    expect(found).not.toContain(wantsYounger.userId);
  });

  it('uses the smaller of the two distance limits and shows rounded distances', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c, maxDistanceKm: 50 }));
    // ~22 km north (0.2 degrees of latitude).
    const near = await createPerson(t, man({ ...c, location: { lat: c.location.lat + 0.2, lng: 10 } }));
    const nearButStrict = await createPerson(t, man({ ...c, location: { lat: c.location.lat + 0.2, lng: 10 }, maxDistanceKm: 10 }));
    const far = await createPerson(t, man({ ...c, location: { lat: c.location.lat + 0.6, lng: 10 } }));
    const res = await discover(t, viewer);
    const found = res.cards.map((x) => x.userId);
    expect(found).toContain(near.userId);
    expect(found).not.toContain(nearButStrict.userId);
    expect(found).not.toContain(far.userId);
    const card = res.cards.find((x) => x.userId === near.userId)!;
    expect(card.distanceKm).toBe(22);
  });

  it('falls back to the same town when someone has not shared a location', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c }));
    const sameTown = await createPerson(t, man({ city: c.city, location: null }));
    const otherTown = await createPerson(t, man({ city: `${c.city} North`, location: null }));
    const found = await ids(viewer);
    expect(found).toContain(sameTown.userId);
    expect(found).not.toContain(otherTown.userId);
    const card = (await discover(t, viewer)).cards.find((x) => x.userId === sameTown.userId)!;
    expect(card.distanceKm).toBeNull();
  });

  it('only pairs people who share at least one intent tag', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c, intents: ['friends', 'casual'], seekGenders: ['woman', 'man'] }));
    const friend = await createPerson(t, woman({ ...c, intents: ['friends'], seekGenders: ['woman'] }));
    const casual = await createPerson(t, man({ ...c, intents: ['relationship', 'casual'] }));
    const relationshipOnly = await createPerson(t, man({ ...c, intents: ['relationship'] }));
    const found = await ids(viewer);
    expect(found).toContain(friend.userId);
    expect(found).toContain(casual.userId);
    expect(found).not.toContain(relationshipOnly.userId);
    expect(await ids(relationshipOnly)).not.toContain(viewer.userId);
    const card = (await discover(t, viewer)).cards.find((x) => x.userId === casual.userId)!;
    expect(card.intents).toEqual(['relationship', 'casual']);
    expect(card.reasons).toContain("You're both up for something casual");
  });

  it('hides hidden profiles, people without an approved photo, and unverified accounts', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c }));
    const hidden = await createPerson(t, man({ ...c }));
    await t.app.inject({ method: 'PUT', url: '/v1/me/visibility', headers: auth(hidden.token), payload: { visible: false } });
    const pendingPhoto = await createPerson(t, man({ ...c }));
    await t.pool.query(`update photos set moderation_status = 'pending' where user_id = $1`, [pendingPhoto.userId]);
    const suspended = await createPerson(t, man({ ...c }));
    await t.pool.query(`update users set status = 'suspended', suspended_until = now() + interval '1 day' where id = $1`, [
      suspended.userId,
    ]);
    const visible = await createPerson(t, man({ ...c }));
    const found = await ids(viewer);
    expect(found).toEqual([visible.userId]);
  });

  it('excludes blocked people in both directions', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c }));
    const blockedByViewer = await createPerson(t, man({ ...c }));
    const blockedViewer = await createPerson(t, man({ ...c }));
    await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(viewer.token), payload: { userId: blockedByViewer.userId } });
    await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(blockedViewer.token), payload: { userId: viewer.userId } });
    const found = await ids(viewer);
    expect(found).not.toContain(blockedByViewer.userId);
    expect(found).not.toContain(blockedViewer.userId);
  });

  it('does not show people you passed on, or who passed on you, for 30 days', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c }));
    const passed = await createPerson(t, man({ ...c }));
    const passedOnViewer = await createPerson(t, man({ ...c }));
    await swipe(t, viewer, passed, 'pass');
    await swipe(t, passedOnViewer, viewer, 'pass');
    let found = await ids(viewer);
    expect(found).not.toContain(passed.userId);
    expect(found).not.toContain(passedOnViewer.userId);
    await t.pool.query(`update swipes set created_at = now() - interval '31 days' where target_id in ($1, $2)`, [
      passed.userId,
      viewer.userId,
    ]);
    found = await ids(viewer);
    expect(found).toContain(passed.userId);
    expect(found).toContain(passedOnViewer.userId);
  });

  it('requires onboarding to be finished', async () => {
    const r = await register(t);
    const res = await t.app.inject({ method: 'GET', url: '/v1/discovery', headers: auth(r.token) });
    expect(res.statusCode).toBe(403);
  });
});

describe('ranking modes', () => {
  it('ranks by shared interests in compatibility mode and explains why', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c, interests: ['jazz', 'climbing', 'coffee', 'chess'], languages: ['en', 'es'] }));
    const lots = await createPerson(t, man({ ...c, interests: ['jazz', 'climbing', 'coffee'], languages: ['es'] }));
    const none = await createPerson(t, man({ ...c, interests: ['football', 'gym', 'techno'], intents: ['relationship', 'casual'] }));
    const res = await discover(t, viewer);
    expect(res.mode).toBe('compatibility');
    expect(res.explanation).toMatch(/never rate looks/);
    expect(res.cards.map((x) => x.userId)).toEqual([lots.userId, none.userId]);
    const top = res.cards[0]!;
    expect(top.sharedInterests.sort()).toEqual(['climbing', 'coffee', 'jazz']);
    expect(top.reasons).toContain('You both like jazz, climbing and coffee');
    expect(top.reasons).toContain("You're both looking for a relationship");
    expect(top.reasons).toContain('You both speak Spanish');
  });

  it('random mode returns only eligible people and says it is random', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c }));
    const eligible = await Promise.all([1, 2, 3].map(() => createPerson(t, man({ ...c }))));
    await createPerson(t, woman({ ...c }));
    const res = await discover(t, viewer, 'random');
    expect(res.explanation).toMatch(/random order/);
    expect(res.cards.map((x) => x.userId).sort()).toEqual(eligible.map((e) => e.userId).sort());
    expect(res.cards[0]!.reasons[0]).toMatch(/random/);
  });

  it('hides distance and activity from people who hide their own (reciprocal)', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c }));
    const other = await createPerson(t, man({ ...c }));
    await t.app.inject({
      method: 'PATCH',
      url: '/v1/me/privacy',
      headers: auth(viewer.token),
      payload: { showDistance: false, showActiveStatus: false },
    });
    const card = (await discover(t, viewer)).cards.find((x) => x.userId === other.userId)!;
    expect(card.distanceKm).toBeNull();
    expect(card.activeRecently).toBeNull();
    const reverse = (await discover(t, other)).cards.find((x) => x.userId === viewer.userId)!;
    expect(reverse.distanceKm).toBeNull();
    expect(reverse.activeRecently).toBeNull();
  });

  it('never includes private fields in cards', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c }));
    await createPerson(t, man({ ...c }));
    const res = await t.app.inject({ method: 'GET', url: '/v1/discovery', headers: auth(viewer.token) });
    expect(res.body).not.toMatch(/email|date_of_birth|dateOfBirth|lat_snapped|"lat"|"lng"/);
  });
});

describe('rate limits', () => {
  it('rejects bad query values', async () => {
    const c = city();
    const viewer = await createPerson(t, woman({ ...c }));
    const res = await t.app.inject({ method: 'GET', url: '/v1/discovery?mode=hot', headers: auth(viewer.token) });
    expect(res.statusCode).toBe(400);
    expect(json<ApiErrorBody>(res).error.fields?.mode).toBeDefined();
  });
});
