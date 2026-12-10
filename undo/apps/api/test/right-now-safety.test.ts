import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CheckInDto, ConversationSummaryDto, MeetupDto, RightNowMatchResultDto, RightNowStateDto, SafetyDto } from '@undo/shared';
import { auth, createPerson, createTestContext, json, sleep, type Person, type PersonOptions, type TestContext } from './helpers';
import { FakePlaces } from './fake-places';
import { sendMissedCheckIns } from '../src/safety/checkins';
import { runMeetJobs } from '../src/meet-jobs';

let t: TestContext;
beforeAll(async () => {
  t = await createTestContext({}, { places: new FakePlaces() });
});
afterAll(async () => {
  await t.close();
});

const log = { error: () => undefined, warn: () => undefined };
let spot = 0;
/** Each test gets its own corner of the map. */
function place() {
  spot += 1;
  return { city: `Nowton ${spot}`, location: { lat: 40 - spot * 3, lng: -30 } };
}
const woman = (o: PersonOptions = {}) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...o });
const man = (o: PersonOptions = {}) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

const state = async (p: Person) => json<RightNowStateDto>(await t.app.inject({ method: 'GET', url: '/v1/right-now', headers: auth(p.token) }));
const available = (p: Person, intent: string, extra: Record<string, unknown> = {}) =>
  t.app.inject({ method: 'PUT', url: '/v1/right-now', headers: auth(p.token), payload: { intent, hours: 2, ...extra } });
const ask = (from: Person, to: Person) => t.app.inject({ method: 'POST', url: '/v1/right-now/requests', headers: auth(from.token), payload: { userId: to.userId } });
const reply = (p: Person, from: Person, answer: 'accept' | 'decline') =>
  t.app.inject({ method: 'POST', url: `/v1/right-now/requests/${from.userId}/answer`, headers: auth(p.token), payload: { answer } });
const chats = async (p: Person) => json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(p.token) }));
const meetup = async (p: Person, conversationId: string) =>
  json<MeetupDto | null>(await t.app.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/meetup`, headers: auth(p.token) }));

/** Two people nearby, both available for coffee, who said yes to each other. */
async function meetNow(): Promise<{ a: Person; b: Person; conversationId: string }> {
  const where = place();
  const a = await createPerson(t, { ...woman(where), name: 'Ana' });
  const b = await createPerson(t, { ...man(where), name: 'Ben' });
  await available(a, 'coffee');
  await available(b, 'coffee');
  await ask(a, b);
  const res = json<RightNowMatchResultDto>(await reply(b, a, 'accept'));
  expect(res.matched).toBe(true);
  await sleep(100);
  return { a, b, conversationId: res.conversationId! };
}

describe('Right Now', () => {
  it('is for verified people, and Casual only with the Casual tag', async () => {
    const where = place();
    const unverified = await createPerson(t, woman(where));
    await t.pool.query(`update age_checks set status = 'failed' where user_id = $1`, [unverified.userId]);
    expect((await available(unverified, 'coffee')).json().error.code).toBe('not_verified');
    expect((await state(unverified)).verified).toBe(false);

    const p = await createPerson(t, woman(where));
    expect((await available(p, 'casual')).json().error.code).toBe('casual_tag_needed');
    expect((await state(p)).casualAllowed).toBe(false);
    const c = await createPerson(t, { ...woman(where), intents: ['casual'] });
    expect((await available(c, 'casual')).statusCode).toBe(200);
    expect((await available(p, 'coffee', { hours: 5 })).statusCode).toBe(400);
    expect((await available(p, 'coffee', { hours: 0 })).statusCode).toBe(400);
  });

  it('needs a location', async () => {
    const p = await createPerson(t, { ...woman(place()), location: null });
    expect((await available(p, 'walk')).json().error.code).toBe('location_needed');
    const ok = json<RightNowStateDto>(await available(p, 'walk', { location: { lat: 10.123456, lng: 10.654321 } }));
    expect(ok.mine?.intent).toBe('walk');
    // Stored snapped, not exact.
    const { rows } = await t.pool.query<{ lat: number }>(`select lat from right_now where user_id = $1`, [p.userId]);
    expect(rows[0]!.lat).not.toBe(10.123456);
  });

  it('shows nearby people available for the same thing, and ends by itself', async () => {
    const where = place();
    const a = await createPerson(t, woman(where));
    const b = await createPerson(t, { ...man(where), name: 'Ben' });
    const far = await createPerson(t, { ...man(where), location: { lat: where.location.lat + 0.3, lng: where.location.lng } });
    const other = await createPerson(t, man(where));
    expect((await state(a)).people).toEqual([]); // not available yet: nobody shown
    const on = json<RightNowStateDto>(await available(a, 'drinks'));
    expect(new Date(on.mine!.endsAt).getTime()).toBeGreaterThan(Date.now() + 2 * 3_600_000 - 60_000);
    await available(b, 'drinks');
    await available(far, 'drinks'); // about 33 km away: too far for Right Now
    await available(other, 'food');
    const people = (await state(a)).people;
    expect(people.map((p) => p.displayName)).toEqual(['Ben']);
    expect(people[0]!.photos.length).toBe(1);

    await t.pool.query(`update right_now set started_at = now() - interval '2 hours', ends_at = now() - interval '1 second' where user_id = $1`, [b.userId]);
    expect((await state(a)).people).toEqual([]);
    await runMeetJobs(t.deps, log, { prune: false });
    expect((await t.pool.query(`select 1 from right_now where user_id = $1`, [b.userId])).rows).toHaveLength(0);
    expect((await t.app.inject({ method: 'DELETE', url: '/v1/right-now', headers: auth(a.token) })).json().mine).toBeNull();
  });

  it('needs both to say yes; a decline is never shown', async () => {
    const where = place();
    const a = await createPerson(t, woman(where));
    const b = await createPerson(t, man(where));
    await available(a, 'coffee');
    await available(b, 'coffee');
    expect(json<RightNowMatchResultDto>(await ask(a, b)).matched).toBe(false);
    expect((await state(a)).people[0]!.requested).toBe(true);
    expect((await state(b)).incoming.map((r) => r.from.userId)).toEqual([a.userId]);
    expect((await reply(b, a, 'decline')).statusCode).toBe(200);
    expect((await state(b)).incoming).toEqual([]);
    // To Ana it still just looks like waiting; asking again changes nothing.
    expect((await state(a)).people[0]!.requested).toBe(true);
    await ask(a, b);
    expect((await state(b)).incoming).toEqual([]);
    expect(await chats(a)).toHaveLength(0);
  });

  it('matches when both say yes, ends Right Now for both, and suggests a public place', async () => {
    const { a, b, conversationId } = await meetNow();
    const [chat] = await chats(a);
    expect(chat?.conversationId).toBe(conversationId);
    expect(chat?.origin).toBe('right_now');
    expect((await state(a)).mine).toBeNull();
    expect((await state(b)).mine).toBeNull();
    const m = (await meetup(b, conversationId))!;
    expect(m).toMatchObject({ kind: 'right_now', vibe: 'coffee', area: 'Between you both', venueStatus: 'found', reveal: null, checkIn: null });
    expect(m.venue?.name).toBe('Test coffee place');
    expect(m.venue?.mapUrl).toMatch(/^https:\/\/www\.openstreetmap\.org\//);
    // Asking each other at the same time is also both saying yes.
    const where = place();
    const c = await createPerson(t, woman(where));
    const d = await createPerson(t, man(where));
    await available(c, 'walk');
    await available(d, 'walk');
    await ask(c, d);
    expect(json<RightNowMatchResultDto>(await ask(d, c)).matched).toBe(true);
  });
});

describe('Safety: trusted contact, safety link and check-in', () => {
  const linkIn = (text: string) => /\/safe\/([A-Za-z0-9_-]{43})/.exec(text)?.[1];
  const page = (token: string) => t.app.inject({ method: 'GET', url: `/safe/${token}` });
  const share = (p: Person, conversationId: string, minutes: number) =>
    t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/meetup/share`,
      headers: auth(p.token),
      payload: { checkInAt: new Date(Date.now() + minutes * 60_000).toISOString(), timeZone: 'Europe/London' },
    });
  const action = (p: Person, id: string, what: string, payload?: unknown) =>
    t.app.inject({ method: 'POST', url: `/v1/safety/check-ins/${id}/${what}`, headers: auth(p.token), payload: payload as object });

  it('shares the date with a trusted contact and keeps them posted', async () => {
    const { a, b, conversationId } = await meetNow();
    const contact = `mum-${crypto.randomUUID()}@example.com`;
    expect((await share(a, conversationId, 90)).json().error.code).toBe('no_trusted_contact');
    const saved = json<SafetyDto>(
      await t.app.inject({ method: 'PUT', url: '/v1/safety/contact', headers: auth(a.token), payload: { name: 'Mum', email: ` ${contact.toUpperCase()} ` } }),
    );
    expect(saved.contact).toEqual({ name: 'Mum', email: contact });
    expect((await share(a, conversationId, 5)).json().error.code).toBe('check_in_time');
    expect((await share(a, conversationId, 13 * 60)).statusCode).toBe(400);

    const shared = json<MeetupDto>(await share(a, conversationId, 90));
    expect(shared.checkIn).toMatchObject({ contactName: 'Mum', status: 'active', checkOnMeAt: null });
    // The other person never sees it.
    expect((await meetup(b, conversationId))!.checkIn).toBeNull();
    const first = t.mailer.lastTo(contact)!;
    expect(first.subject).toBe('Ana shared their date details with you');
    expect(first.text).toContain('Who: Ben, 28');
    expect(first.text).toContain('Test coffee place');
    expect(first.text).toContain('(Europe/London)');
    const token = linkIn(first.text)!;
    expect(token).toBeDefined();
    // Only a hash of the link is stored.
    expect((await t.pool.query(`select 1 from safety_checkins where token_hash::text like $1`, [`%${token}%`])).rows).toHaveLength(0);

    const open = await page(token);
    expect(open.statusCode).toBe(200);
    expect(open.headers['content-security-policy']).toContain("default-src 'none'");
    expect(open.headers['cache-control']).toBe('no-store');
    expect(open.body).toContain('Ana is meeting someone from UNDO');
    expect(open.body).toContain('plans to check in by');
    expect(open.body).toContain('© OpenStreetMap contributors');
    expect((await page('x'.repeat(43))).statusCode).toBe(404);
    expect((await page('nope')).statusCode).toBe(404);

    const id = shared.checkIn!.id;
    const help = json<CheckInDto>(await action(a, id, 'check-on-me'));
    expect(help.checkOnMeAt).not.toBeNull();
    expect(t.mailer.lastTo(contact)!.subject).toBe('Ana asked you to check on them');
    expect(linkIn(t.mailer.lastTo(contact)!.text)).toBe(token); // the same link every time
    expect((await page(token)).body).toContain('asked you to check on them');

    const extended = json<CheckInDto>(await action(a, id, 'extend', { minutes: 30 }));
    expect(new Date(extended.checkInAt).getTime()).toBeGreaterThan(Date.now() + 115 * 60_000);
    expect((await action(a, id, 'extend', { minutes: 45 })).statusCode).toBe(400);

    expect(json<CheckInDto>(await action(a, id, 'ok')).status).toBe('ok');
    expect(t.mailer.lastTo(contact)!.subject).toBe('Ana checked in');
    expect((await page(token)).body).toContain('says they’re OK');
    expect((await action(a, id, 'extend', { minutes: 30 })).json().error.code).toBe('check_in_not_running');
    // Someone else's check-in is invisible.
    expect((await action(b, id, 'ok')).statusCode).toBe(404);

    const safety = json<SafetyDto>(await t.app.inject({ method: 'GET', url: '/v1/safety', headers: auth(a.token) }));
    expect(safety.checkIns[0]).toMatchObject({ id, status: 'ok', title: 'Meeting now (Coffee) with Ben' });
  });

  it('emails the contact once when a check-in is missed, and a new share replaces the old one', async () => {
    const { a, conversationId } = await meetNow();
    const contact = `friend-${crypto.randomUUID()}@example.com`;
    await t.app.inject({ method: 'PUT', url: '/v1/safety/contact', headers: auth(a.token), payload: { name: 'Sam', email: contact } });
    const old = json<MeetupDto>(await share(a, conversationId, 60)).checkIn!;
    const current = json<MeetupDto>(await share(a, conversationId, 120)).checkIn!;
    expect(current.id).not.toBe(old.id);
    const oldToken = linkIn(t.mailer.sent.filter((m) => m.to === contact)[0]!.text)!;
    const oldPage = (await page(oldToken)).body;
    expect(oldPage).toContain('stopped sharing');
    expect(oldPage).not.toContain('Ben');
    expect((await page(linkIn(t.mailer.lastTo(contact)!.text)!)).body).toContain('Ben');

    await t.pool.query(`update safety_checkins set check_in_at = now() - interval '1 minute' where id = $1`, [current.id]);
    const before = t.mailer.sent.length;
    expect(await sendMissedCheckIns(t.deps, log)).toBe(1);
    expect(await sendMissedCheckIns(t.deps, log)).toBe(0);
    expect(t.mailer.sent.length).toBe(before + 1);
    const alert = t.mailer.lastTo(contact)!;
    expect(alert.subject).toBe('Ana hasn’t checked in');
    expect(alert.text).toContain('call 999'); // UK profile
    expect((await page(linkIn(alert.text)!)).body).toContain('hasn’t checked in');

    // Checking in late still tells the contact they're OK.
    expect(json<CheckInDto>(await action(a, current.id, 'ok')).status).toBe('ok');
    expect(t.mailer.lastTo(contact)!.subject).toBe('Ana checked in');
  });

  it('stops sharing on request', async () => {
    const { a, conversationId } = await meetNow();
    const contact = `pal-${crypto.randomUUID()}@example.com`;
    await t.app.inject({ method: 'PUT', url: '/v1/safety/contact', headers: auth(a.token), payload: { name: 'Pal', email: contact } });
    const c = json<MeetupDto>(await share(a, conversationId, 60)).checkIn!;
    expect(json<CheckInDto>(await action(a, c.id, 'stop')).status).toBe('stopped');
    expect(t.mailer.lastTo(contact)!.subject).toBe('Ana stopped sharing their date details');
    // The link no longer shows who or where.
    const stoppedPage = (await page(linkIn(t.mailer.sent.filter((m) => m.to === contact)[0]!.text)!)).body;
    expect(stoppedPage).toContain('Ana stopped sharing these details');
    expect(stoppedPage).not.toContain('Ben');
    expect(stoppedPage).not.toContain('Test coffee place');
    expect((await action(a, c.id, 'check-on-me')).json().error.code).toBe('check_in_stopped');
    await t.pool.query(`update safety_checkins set check_in_at = now() - interval '1 minute' where id = $1`, [c.id]);
    expect(await sendMissedCheckIns(t.deps, log)).toBe(0);
  });

  it('is reachable without the test copy’s password', async () => {
    const gated = await createTestContext({ previewPassword: 'let-me-in-please' });
    try {
      const res = await gated.app.inject({ method: 'GET', url: `/safe/${'a'.repeat(43)}` });
      expect(res.statusCode).toBe(404);
      expect(res.body).toContain('This link has expired or doesn’t exist.');
      expect((await gated.app.inject({ method: 'GET', url: '/v1/capabilities' })).statusCode).not.toBe(200);
    } finally {
      await gated.close();
    }
  });
});
