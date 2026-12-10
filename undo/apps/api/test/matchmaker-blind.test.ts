import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  BlindJoinResultDto,
  ConversationSummaryDto,
  IntrosDto,
  MeetupDto,
} from '@undo/shared';
import { auth, createPerson, createTestContext, json, makeJpeg, multipartBody, sleep, type Person, type PersonOptions, type TestContext } from './helpers';
import { FakePlaces } from './fake-places';
import { blindStart, meetingAreaLabel } from '../src/meetups/routes';

let t: TestContext;
const places = new FakePlaces();
beforeAll(async () => {
  t = await createTestContext({}, { places });
});
afterAll(async () => {
  await t.close();
});

let spot = 0;
/** Each test gets its own corner of the map, so earlier tests' people don't interfere. */
function place() {
  spot += 1;
  return { city: `Blindton ${spot}`, location: { lat: -50 + spot * 3, lng: 20 } };
}
const woman = (o: PersonOptions = {}) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...o });
const man = (o: PersonOptions = {}) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

async function connect(a: Person, b: Person) {
  const c = await t.app.inject({ method: 'GET', url: '/v1/connections', headers: auth(b.token) });
  const { code } = json<{ code: string }>(c);
  expect((await t.app.inject({ method: 'POST', url: '/v1/connections', headers: auth(a.token), payload: { code } })).statusCode).toBe(200);
  expect((await t.app.inject({ method: 'POST', url: `/v1/connections/${a.userId}/accept`, headers: auth(b.token) })).statusCode).toBe(200);
}
const intros = async (p: Person) => json<IntrosDto>(await t.app.inject({ method: 'GET', url: '/v1/intros', headers: auth(p.token) }));
const introduce = (m: Person, a: Person, b: Person, extra: Record<string, unknown> = {}) =>
  t.app.inject({ method: 'POST', url: '/v1/intros', headers: auth(m.token), payload: { userA: a.userId, userB: b.userId, note: 'You both love terrible puns.', ...extra } });
const answer = (p: Person, id: string, a: 'accept' | 'decline') =>
  t.app.inject({ method: 'POST', url: `/v1/intros/${id}/answer`, headers: auth(p.token), payload: { answer: a } });
const chats = async (p: Person) => json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(p.token) }));
const meetup = async (p: Person, conversationId: string) =>
  json<MeetupDto | null>(await t.app.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/meetup`, headers: auth(p.token) }));

async function trio() {
  const where = place();
  const friend = await createPerson(t, { ...woman(where), name: 'Friend' });
  const a = await createPerson(t, { ...woman(where), name: 'Ana' });
  const b = await createPerson(t, { ...man(where), name: 'Ben' });
  await connect(friend, a);
  await connect(friend, b);
  return { friend, a, b };
}

describe('Matchmaker', () => {
  it('only introduces two of your connections', async () => {
    const where = place();
    const friend = await createPerson(t, woman(where));
    const a = await createPerson(t, woman(where));
    const b = await createPerson(t, man(where));
    await connect(friend, a);
    const res = await introduce(friend, a, b);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('not_connected');
    expect((await introduce(friend, a, a)).statusCode).toBe(400);
  });

  it('matches them when both accept', async () => {
    const { friend, a, b } = await trio();
    const created = await introduce(friend, a, b);
    expect(created.statusCode).toBe(201);
    const sent = json<IntrosDto>(created).sent[0]!;
    expect(sent.state).toBe('waiting');
    expect(sent.people!.map((p) => p.displayName).sort()).toEqual(['Ana', 'Ben']);

    const forA = (await intros(a)).received[0]!;
    expect(forA.state).toBe('waiting_for_you');
    expect(forA.matchmaker?.displayName).toBe('Friend');
    expect(forA.other?.displayName).toBe('Ben');
    expect(forA.other?.photos.length).toBe(1);
    expect(forA.note).toBe('You both love terrible puns.');
    // Asked twice while the first is open: no.
    expect((await introduce(friend, a, b, { note: 'Again' })).json().error.code).toBe('intro_exists');

    await answer(b, forA.id, 'accept');
    expect((await intros(b)).received[0]!.state).toBe('waiting');
    expect(await chats(b)).toHaveLength(0);
    expect((await answer(a, forA.id, 'accept')).statusCode).toBe(200);
    const [chat] = await chats(a);
    expect(chat?.other.displayName).toBe('Ben');
    expect(chat?.origin).toBe('matchmaker');
    expect((await intros(friend)).sent[0]!.state).toBe('matched');
    expect((await intros(b)).received[0]!.conversationId).toBe(chat?.conversationId);
    // Already matched: they can't be introduced again.
    expect((await introduce(friend, a, b, { note: 'Again?' })).statusCode).toBe(409);
  });

  it('keeps a decline private, and doesn’t ask again', async () => {
    const { friend, a, b } = await trio();
    const first = json<IntrosDto>(await introduce(friend, a, b)).sent[0]!;
    // Ana says yes; Ben says no. Ana and the friend still just see it waiting.
    expect((await answer(a, first.id, 'accept')).statusCode).toBe(200);
    expect((await answer(b, first.id, 'decline')).statusCode).toBe(200);
    expect((await intros(a)).received[0]!.state).toBe('waiting');
    expect((await intros(friend)).sent[0]!.state).toBe('waiting');
    expect((await intros(b)).received).toHaveLength(0);
    expect((await answer(b, first.id, 'accept')).statusCode).toBe(409);
    expect(await chats(a)).toHaveLength(0);

    // The friend withdraws and tries again, or another friend tries: Ben isn't asked again.
    await t.app.inject({ method: 'DELETE', url: `/v1/intros/${first.id}`, headers: auth(friend.token) });
    expect((await introduce(friend, a, b, { note: 'Second time lucky.' })).statusCode).toBe(201);
    const other = await createPerson(t, woman({ city: 'Elsewhere' }));
    await connect(other, a);
    await connect(other, b);
    expect((await introduce(other, a, b)).statusCode).toBe(201);
    expect((await intros(b)).received).toHaveLength(0);
    const forA = (await intros(a)).received;
    expect(forA.map((i) => i.state)).toEqual(['waiting_for_you', 'waiting_for_you']);
    await answer(a, forA[0]!.id, 'accept');
    expect(await chats(a)).toHaveLength(0);
    expect((await intros(other)).sent[0]!.state).toBe('waiting');
  });

  it('remembers a no for 90 days, through the nightly clean-up', async () => {
    const { runMeetJobs } = await import('../src/meet-jobs');
    const prune = () => runMeetJobs(t.deps, { error: () => undefined, warn: () => undefined }, { prune: true });
    const { friend, a, b } = await trio();
    const first = json<IntrosDto>(await introduce(friend, a, b)).sent[0]!;
    expect((await answer(b, first.id, 'decline')).statusCode).toBe(200);
    // An unanswered intro to someone else, long expired: the clean-up deletes it.
    const c = await createPerson(t, woman({ city: 'Elsewhere' }));
    await connect(friend, c);
    const unanswered = json<IntrosDto>(await introduce(friend, a, c)).sent.find((i) => i.id !== first.id)!;
    const age = (id: string, days: number) =>
      t.pool.query(`update intros set created_at = now() - make_interval(days => $2), expires_at = now() - make_interval(days => $2 - 7) where id = $1`, [id, days]);
    await age(first.id, 60);
    await age(unanswered.id, 60);
    await prune();
    const left = await t.pool.query<{ id: string }>(`select id from intros where id = any($1::uuid[])`, [[first.id, unanswered.id]]);
    expect(left.rows.map((r) => r.id)).toEqual([first.id]);

    // Two months on, Ben still isn't asked about Ana.
    expect((await introduce(friend, a, b, { note: 'Try again?' })).statusCode).toBe(201);
    expect((await intros(b)).received).toHaveLength(0);

    // After 90 days the no is forgotten, and a new intro reaches Ben.
    await t.pool.query(
      `update intros set created_at = now() - interval '91 days', expires_at = now() - interval '84 days' where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)`,
      [a.userId, b.userId],
    );
    await prune();
    expect((await introduce(friend, a, b, { note: 'Third time?' })).statusCode).toBe(201);
    expect((await intros(b)).received.map((i) => i.state)).toEqual(['waiting_for_you']);
  });

  it('says the same thing whatever stops an intro, and respects "Friends can introduce me"', async () => {
    const { friend, a, b } = await trio();
    await t.app.inject({ method: 'PATCH', url: '/v1/me/privacy', headers: auth(b.token), payload: { allowIntros: false } });
    const off = await introduce(friend, a, b);
    expect(off.statusCode).toBe(409);
    expect(off.json().error.message).toBe('You can’t introduce these two right now.');
    await t.app.inject({ method: 'PATCH', url: '/v1/me/privacy', headers: auth(b.token), payload: { allowIntros: true } });
    await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(a.token), payload: { userId: b.userId } });
    const blocked = await introduce(friend, a, b);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.message).toBe(off.json().error.message);
  });

  it('lets the friend withdraw, and closes the intro when one blocks the other', async () => {
    const { friend, a, b } = await trio();
    const one = json<IntrosDto>(await introduce(friend, a, b)).sent[0]!;
    expect((await t.app.inject({ method: 'DELETE', url: `/v1/intros/${one.id}`, headers: auth(friend.token) })).statusCode).toBe(200);
    expect((await intros(a)).received).toHaveLength(0);
    const two = json<IntrosDto>(await introduce(friend, a, b, { note: 'Try again' })).sent.find((i) => i.state === 'waiting')!;
    await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(b.token), payload: { userId: a.userId } });
    expect((await answer(a, two.id, 'accept')).statusCode).toBe(409);
  });

  it('sets up a blind date: no photos, a public venue, photos only after both reveal', async () => {
    const { friend, a, b } = await trio();
    const startsAt = new Date(Date.now() + 26 * 3_600_000).toISOString();
    const tooSoon = await introduce(friend, a, b, {
      blind: { startsAt: new Date(Date.now() + 3_600_000).toISOString(), vibe: 'coffee', area: { label: 'Shoreditch', lat: 51.52, lng: -0.08 } },
    });
    expect(tooSoon.statusCode).toBe(400);
    const res = await introduce(friend, a, b, { blind: { startsAt, vibe: 'coffee', area: { label: 'Shoreditch', lat: 51.52, lng: -0.08 } } });
    expect(res.statusCode).toBe(201);
    const forA = (await intros(a)).received[0]!;
    expect(forA.blind).toEqual({ startsAt, vibe: 'coffee', area: 'Shoreditch' });
    expect(forA.other?.photos).toEqual([]);
    expect(forA.other?.photosHidden).toBe(true);
    // A blind intro must be answered a couple of hours before the date.
    expect(new Date(forA.expiresAt).getTime()).toBeLessThanOrEqual(new Date(startsAt).getTime() - 2 * 3_600_000 + 1000);

    await answer(a, forA.id, 'accept');
    await answer(b, forA.id, 'accept');
    const [chat] = await chats(a);
    expect(chat?.other.photos).toEqual([]);
    expect(chat?.other.photosHidden).toBe(true);

    await sleep(100); // the venue is looked up in the background
    const m = (await meetup(a, chat!.conversationId))!;
    expect(m.kind).toBe('blind_date');
    expect(m.introducedBy).toBe('Friend');
    expect(m.venueStatus).toBe('found');
    expect(m.venue?.name).toBe('Test coffee place');
    expect(m.reveal).toMatchObject({ open: false, mine: false, revealed: false });
    expect(m.emergencyNumber).toBe('999');

    // No photo messages on a blind date (even after a reply).
    await t.app.inject({ method: 'POST', url: `/v1/conversations/${chat!.conversationId}/messages`, headers: auth(b.token), payload: { body: 'Hi!', clientId: crypto.randomUUID() } });
    const body = multipartBody('photo', 'a.jpg', 'image/jpeg', await makeJpeg());
    const photo = await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${chat!.conversationId}/images?clientId=${crypto.randomUUID()}`,
      headers: { ...auth(a.token), ...body.headers },
      payload: body.payload,
    });
    expect(photo.statusCode).toBe(409);
    expect(photo.json().error.code).toBe('blind_date_photos');

    // Reveal opens an hour after the date starts.
    expect((await t.app.inject({ method: 'POST', url: `/v1/conversations/${chat!.conversationId}/meetup/reveal`, headers: auth(a.token) })).statusCode).toBe(409);
    await t.pool.query(`update meetups set starts_at = now() - interval '2 hours' where id = $1`, [m.id]);
    const mine = json<MeetupDto>(await t.app.inject({ method: 'POST', url: `/v1/conversations/${chat!.conversationId}/meetup/reveal`, headers: auth(a.token) }));
    expect(mine.reveal).toMatchObject({ open: true, mine: true, revealed: false });
    expect((await chats(b))[0]?.other.photos).toEqual([]);
    const both = json<MeetupDto>(await t.app.inject({ method: 'POST', url: `/v1/conversations/${chat!.conversationId}/meetup/reveal`, headers: auth(b.token) }));
    expect(both.reveal?.revealed).toBe(true);
    expect((await chats(a))[0]?.other.photos.length).toBe(1);
    expect((await chats(b))[0]?.other.photosHidden).toBeUndefined();
  });
});

describe('Blind Date pool', () => {
  const join = (p: Person, body: Record<string, unknown>) => t.app.inject({ method: 'PUT', url: '/v1/blind-date/pool', headers: auth(p.token), payload: body });
  const window = (fromHours: number, toHours: number) => ({
    windowStart: new Date(Date.now() + fromHours * 3_600_000).toISOString(),
    windowEnd: new Date(Date.now() + toHours * 3_600_000).toISOString(),
  });

  it('is for verified people only', async () => {
    const p = await createPerson(t, woman(place()));
    await t.pool.query(`update age_checks set status = 'failed' where user_id = $1`, [p.userId]);
    const res = await join(p, { ...window(24, 30), vibe: 'drinks', area: null });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('not_verified');
  });

  it('waits, then matches the next person who fits, with no photos either way', async () => {
    const where = place();
    const a = await createPerson(t, { ...woman(where), name: 'Ana' });
    const b = await createPerson(t, { ...man(where), name: 'Ben' });
    const first = json<BlindJoinResultDto>(await join(a, { ...window(24, 30), vibe: 'drinks', area: null }));
    expect(first.matched).toBe(false);
    expect(first.state.entry).toMatchObject({ vibe: 'drinks', area: where.city });

    // A different vibe doesn't match.
    expect(json<BlindJoinResultDto>(await join(b, { ...window(24, 30), vibe: 'coffee', area: null })).matched).toBe(false);
    // Same vibe, but under an hour in common.
    expect(json<BlindJoinResultDto>(await join(b, { ...window(29.5, 40), vibe: 'drinks', area: null })).matched).toBe(false);

    const res = json<BlindJoinResultDto>(await join(b, { ...window(26, 48), vibe: 'drinks', area: null }));
    expect(res.matched).toBe(true);
    expect(res.state.entry).toBeNull();
    expect(res.state.dates).toHaveLength(1);
    const [chat] = await chats(a);
    expect(chat?.conversationId).toBe(res.conversationId);
    expect(chat?.origin).toBe('blind_date');
    expect(chat?.other.photos).toEqual([]);
    await sleep(100);
    const m = (await meetup(b, res.conversationId!))!;
    expect(m.kind).toBe('blind_date');
    // The shared window starts 26 hours from now: on the half hour at or after that.
    const start = new Date(m.startsAt).getTime();
    expect(start).toBeGreaterThanOrEqual(Date.now() + 26 * 3_600_000 - 60_000);
    expect(start % (30 * 60_000)).toBe(0);
    expect(m.venue?.name).toBe('Test drinks place');
    expect((await t.pool.query(`select 1 from blind_pool where user_id in ($1, $2)`, [a.userId, b.userId])).rows).toHaveLength(0);
  });

  it('never matches two people who are connected (they know each other)', async () => {
    const where = place();
    const a = await createPerson(t, woman(where));
    const b = await createPerson(t, man(where));
    await connect(a, b);
    await join(a, { ...window(24, 30), vibe: 'food', area: null });
    expect(json<BlindJoinResultDto>(await join(b, { ...window(24, 30), vibe: 'food', area: null })).matched).toBe(false);
  });

  it('needs an area or a profile location, and leaves the pool on request', async () => {
    const p = await createPerson(t, { ...woman({ city: 'Nowhere' }), location: null });
    expect((await join(p, { ...window(24, 30), vibe: 'walk', area: null })).statusCode).toBe(400);
    const ok = await join(p, { ...window(24, 30), vibe: 'walk', area: { label: 'Hyde Park', lat: 51.507, lng: -0.165 } });
    expect(ok.statusCode).toBe(200);
    const left = await t.app.inject({ method: 'DELETE', url: '/v1/blind-date/pool', headers: auth(p.token) });
    expect(left.json().entry).toBeNull();
  });

  it('tries the venue again when the map service was down', async () => {
    const where = place();
    const a = await createPerson(t, woman(where));
    const b = await createPerson(t, man(where));
    places.failVenues = 1;
    await join(a, { ...window(30, 40), vibe: 'culture', area: null });
    const res = json<BlindJoinResultDto>(await join(b, { ...window(30, 40), vibe: 'culture', area: null }));
    await sleep(100);
    expect((await meetup(a, res.conversationId!))!.venueStatus).toBe('pending');
    await t.pool.query(`update meetups set created_at = now() - interval '2 minutes'`);
    const { runMeetJobs } = await import('../src/meet-jobs');
    await runMeetJobs(t.deps, { error: () => undefined, warn: () => undefined }, { prune: false });
    expect((await meetup(a, res.conversationId!))!.venueStatus).toBe('found');
  });
});

describe('blind date timing helpers', () => {
  it('starts on the half hour, at least an hour from now, with an hour to spare', () => {
    const now = Date.parse('2026-12-10T10:10:00Z');
    expect(blindStart(new Date('2026-12-10T09:00:00Z'), new Date('2026-12-10T14:00:00Z'), now)?.toISOString()).toBe('2026-12-10T11:30:00.000Z');
    expect(blindStart(new Date('2026-12-10T12:00:00Z'), new Date('2026-12-10T12:59:00Z'), now)).toBeNull();
    expect(blindStart(new Date('2026-12-10T12:10:00Z'), new Date('2026-12-10T13:20:00Z'), now)?.toISOString()).toBe('2026-12-10T12:10:00.000Z');
  });
  it('names the meeting area', () => {
    expect(meetingAreaLabel('Shoreditch, Hackney', 'Shoreditch, Hackney')).toBe('Shoreditch, Hackney');
    expect(meetingAreaLabel('Shoreditch, Hackney', 'Dalston, Hackney')).toBe('Between Shoreditch and Dalston');
  });
});

