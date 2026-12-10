import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EventDto, EventsDto, GroupMessageDto, GroupMessagesPageDto, GroupPlanDto, GroupPlansDto, PlaceSearchDto, WhosGoingDto } from '@undo/shared';
import { auth, createPerson, createTestContext, json, openSocket, type Person, type PersonOptions, type TestContext } from './helpers';
import { FakeEvents, FakePlaces } from './fake-places';
import { PlacesUnavailableError } from '../src/places/provider';

let t: TestContext;
const places = new FakePlaces();
const events = new FakeEvents();
beforeAll(async () => {
  t = await createTestContext({}, { places, events });
});
afterAll(async () => {
  await t.close();
});

let spot = 0;
function place() {
  spot += 1;
  return { city: `Irlton ${spot}`, location: { lat: 30 + spot * 2, lng: 100 } };
}
const woman = (o: PersonOptions = {}) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...o });
const man = (o: PersonOptions = {}) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

describe('IRL events', () => {
  const EVENT = 'Z7r9jZ1A7abc';
  const going = (p: Person, body: { going: boolean; visible?: boolean }, id = EVENT) =>
    t.app.inject({ method: 'PUT', url: `/v1/irl/events/ticketmaster/${id}/going`, headers: auth(p.token), payload: body });
  const whosGoing = async (p: Person) =>
    json<WhosGoingDto>(await t.app.inject({ method: 'GET', url: `/v1/irl/events/ticketmaster/${EVENT}/going`, headers: auth(p.token) }));

  it('lists events near you, or in your city when you have no location', async () => {
    const where = place();
    const p = await createPerson(t, woman(where));
    const res = json<EventsDto>(await t.app.inject({ method: 'GET', url: '/v1/irl/events?scope=wide', headers: auth(p.token) }));
    expect(res.available).toBe(true);
    expect(res.notice).toBeNull();
    expect(res.attribution).toContain('Ticketmaster');
    expect(res.events[0]).toMatchObject({ id: EVENT, name: 'Test Night', goingCount: 0, mine: { going: false, visible: false } });
    expect(events.searches.at(-1)).toMatchObject({ radiusKm: 80 });
    expect((events.searches.at(-1) as { lat: number }).lat).toBeCloseTo(where.location.lat, 1);

    const noLocation = await createPerson(t, { ...woman({ city: 'Leeds' }), location: null });
    const cityOnly = json<EventsDto>(await t.app.inject({ method: 'GET', url: '/v1/irl/events', headers: auth(noLocation.token) }));
    expect(cityOnly.notice).toContain('Leeds');
    expect(events.searches.at(-1)).toEqual({ city: 'Leeds', countryCode: 'GB' });
    expect((await t.app.inject({ method: 'GET', url: '/v1/irl/events?scope=everywhere', headers: auth(p.token) })).statusCode).toBe(400);
  });

  it('says honestly when listings aren’t connected', async () => {
    const bare = await createTestContext();
    try {
      const p = await createPerson(bare, woman(place()));
      const res = json<EventsDto>(await bare.app.inject({ method: 'GET', url: '/v1/irl/events', headers: auth(p.token) }));
      expect(res).toMatchObject({ available: false, events: [] });
      expect(res.notice).toContain('aren’t connected');
      expect((await bare.app.inject({ method: 'PUT', url: `/v1/irl/events/ticketmaster/${EVENT}/going`, headers: auth(p.token), payload: { going: true } })).statusCode).toBe(404);
    } finally {
      await bare.close();
    }
  });

  it('shows who else is going only to people who show themselves', async () => {
    const where = place();
    const a = await createPerson(t, { ...woman(where), name: 'Ana' });
    const b = await createPerson(t, { ...man(where), name: 'Ben' });
    const shy = await createPerson(t, { ...man(where), name: 'Shy' });
    expect((await going(a, { going: true }, 'not-a-real-id!')).statusCode).toBe(404);
    expect((await going(a, { going: true }, 'Zunknown123')).statusCode).toBe(404);

    const mine = json<EventDto>(await going(a, { going: true }));
    expect(mine.mine).toEqual({ going: true, visible: false });
    await going(shy, { going: true, visible: false });
    expect(await whosGoing(a)).toEqual({ visibleToYou: false, people: [] });

    await going(a, { going: true, visible: true });
    expect((await whosGoing(a)).people).toEqual([]); // Shy is going but hidden
    expect(json<EventDto>(await going(b, { going: true, visible: true })).goingCount).toBe(2);
    const seen = await whosGoing(a);
    expect(seen.people.map((p) => p.displayName)).toEqual(['Ben']);
    expect(seen.people[0]!.canLike).toBe(true);
    expect((await whosGoing(b)).people.map((p) => p.displayName)).toEqual(['Ana']);

    await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(b.token), payload: { userId: a.userId } });
    expect((await whosGoing(a)).people).toEqual([]);
    await going(b, { going: false });
    const list = json<EventsDto>(await t.app.inject({ method: 'GET', url: '/v1/irl/events', headers: auth(b.token) }));
    expect(list.events[0]!.mine.going).toBe(false);
  });
});

describe('IRL group plans', () => {
  const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const create = (p: Person, extra: Record<string, unknown> = {}) =>
    t.app.inject({
      method: 'POST',
      url: '/v1/irl/plans',
      headers: auth(p.token),
      payload: { title: 'Rooftop drinks', startsAt: soon(24), area: null, address: '12 Secret Street, flat 3', cap: 3, vibe: 'drinks', audience: 'both', ...extra },
    });
  const get = async (p: Person, id: string) => json<GroupPlanDto>(await t.app.inject({ method: 'GET', url: `/v1/irl/plans/${id}`, headers: auth(p.token) }));
  const list = async (p: Person) => json<GroupPlansDto>(await t.app.inject({ method: 'GET', url: '/v1/irl/plans', headers: auth(p.token) }));
  const join = (p: Person, id: string, note?: string) =>
    t.app.inject({ method: 'POST', url: `/v1/irl/plans/${id}/join`, headers: auth(p.token), payload: note ? { note } : {} });
  const decide = (host: Person, id: string, who: Person, approve: boolean) =>
    t.app.inject({ method: 'POST', url: `/v1/irl/plans/${id}/decide`, headers: auth(host.token), payload: { userId: who.userId, approve } });
  const say = (p: Person, id: string, body: string) => t.app.inject({ method: 'POST', url: `/v1/irl/plans/${id}/messages`, headers: auth(p.token), payload: { body } });
  const messages = async (p: Person, id: string) =>
    json<GroupMessagesPageDto>(await t.app.inject({ method: 'GET', url: `/v1/irl/plans/${id}/messages`, headers: auth(p.token) }));

  it('lets anyone host, others ask, the host approve, and opens a group chat', async () => {
    const where = place();
    const host = await createPerson(t, { ...woman(where), name: 'Hana' });
    const guest = await createPerson(t, { ...woman(where), name: 'Gia' });
    const late = await createPerson(t, { ...man(where), name: 'Leo' });
    const extra = await createPerson(t, { ...man(where), name: 'Max' });

    expect((await create(host, { startsAt: soon(0.2) })).json().error.code).toBe('plan_too_soon');
    expect((await create(host, { title: 'Party at www.example.com' })).statusCode).toBe(400);
    const res = await create(host);
    expect(res.statusCode).toBe(201);
    const plan = json<GroupPlanDto>(res);
    expect(plan).toMatchObject({ myStatus: 'host', going: 1, address: '12 Secret Street, flat 3', area: where.city });

    // Others see it nearby, without the address.
    const seen = await list(guest);
    expect(seen.nearby.map((p) => p.id)).toContain(plan.id);
    const outside = await get(guest, plan.id);
    expect(outside.address).toBeNull();
    expect(outside.members).toEqual([]);
    expect((await t.app.inject({ method: 'GET', url: `/v1/irl/plans/${plan.id}/messages`, headers: auth(guest.token) })).statusCode).toBe(404);

    const asked = json<GroupPlanDto>(await join(guest, plan.id, 'I know the area!'));
    expect(asked.myStatus).toBe('requested');
    expect(asked.address).toBeNull();
    expect((await list(guest)).mine.map((p) => p.id)).toEqual([plan.id]);
    const hostView = await get(host, plan.id);
    expect(hostView.requests).toMatchObject([{ displayName: 'Gia', note: 'I know the area!', age: 28 }]);

    const hostSocket = await openSocket(t, host.token);
    const guestSocket = await openSocket(t, guest.token);
    try {
      expect(json<GroupPlanDto>(await decide(host, plan.id, guest, true)).going).toBe(2);
      const inside = await get(guest, plan.id);
      expect(inside.myStatus).toBe('approved');
      expect(inside.address).toBe('12 Secret Street, flat 3');
      expect(inside.members.map((m) => m.displayName)).toEqual(['Hana', 'Gia']);
      expect(inside.requests).toEqual([]);

      // The group chat.
      const sent = await say(guest, plan.id, 'See you there!');
      expect(sent.statusCode).toBe(201);
      const event = await hostSocket.waitFor('group_message.created');
      expect(event.message).toMatchObject({ body: 'See you there!', senderName: 'Gia' });
      expect((await list(host)).mine.find((p) => p.id === plan.id)?.unread).toBe(1);
      await t.app.inject({ method: 'POST', url: `/v1/irl/plans/${plan.id}/read`, headers: auth(host.token) });
      expect((await list(host)).mine.find((p) => p.id === plan.id)?.unread).toBe(0);
      expect(json<GroupMessageDto>(await say(host, plan.id, 'Bring a jacket: weather.example.com')).hasLink).toBe(true);
      expect((await messages(guest, plan.id)).messages.map((m) => m.body)).toEqual(['See you there!', 'Bring a jacket: weather.example.com']);
      await guestSocket.waitFor('group_plan.updated');
    } finally {
      hostSocket.close();
      guestSocket.close();
    }

    // Cap 3: one more fits, then it's full.
    await join(late, plan.id);
    await join(extra, plan.id);
    await decide(host, plan.id, late, true);
    expect((await decide(host, plan.id, extra, true)).json().error.code).toBe('plan_full');
    expect((await join(await createPerson(t, man(where)), plan.id)).json().error.code).toBe('plan_full');
    // A decline is final for this plan.
    await decide(host, plan.id, extra, false);
    expect((await join(extra, plan.id)).json().error.code).toBe('not_this_time');
    expect((await get(extra, plan.id)).address).toBeNull();

    // Leaving frees a place and closes the chat to you; the host can remove people.
    await t.app.inject({ method: 'DELETE', url: `/v1/irl/plans/${plan.id}/join`, headers: auth(late.token) });
    expect((await get(late, plan.id)).address).toBeNull();
    expect((await say(late, plan.id, 'hello?')).statusCode).toBe(404);
    expect((await get(host, plan.id)).going).toBe(2);
    await t.app.inject({ method: 'POST', url: `/v1/irl/plans/${plan.id}/remove`, headers: auth(host.token), payload: { userId: guest.userId } });
    expect((await get(guest, plan.id)).myStatus).toBe('removed');
    expect((await join(guest, plan.id)).json().error.code).toBe('not_this_time');

    // Cancelling closes it.
    expect(json<GroupPlanDto>(await t.app.inject({ method: 'DELETE', url: `/v1/irl/plans/${plan.id}`, headers: auth(host.token) })).cancelled).toBe(true);
    expect((await say(host, plan.id, 'Sorry all')).json().error.code).toBe('plan_closed');
    expect((await list(guest)).nearby.map((p) => p.id)).not.toContain(plan.id);
  });

  it('shows plans only to the people they’re for, and never across a block', async () => {
    const where = place();
    const host = await createPerson(t, woman(where));
    const friendsOnly = await createPerson(t, { ...man(where), intents: ['friends'] });
    const dating = await createPerson(t, man(where));
    const blocked = await createPerson(t, man(where));
    const far = await createPerson(t, { ...man(where), location: { lat: where.location.lat + 1, lng: where.location.lng } });
    const plan = json<GroupPlanDto>(await create(host, { audience: 'dating' }));
    expect((await list(dating)).nearby.map((p) => p.id)).toContain(plan.id);
    expect((await list(friendsOnly)).nearby.map((p) => p.id)).not.toContain(plan.id);
    expect((await join(friendsOnly, plan.id)).json().error.code).toBe('audience');
    expect((await list(far)).nearby.map((p) => p.id)).not.toContain(plan.id); // about 111 km away

    await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(host.token), payload: { userId: blocked.userId } });
    expect((await list(blocked)).nearby.map((p) => p.id)).not.toContain(plan.id);
    expect((await t.app.inject({ method: 'GET', url: `/v1/irl/plans/${plan.id}`, headers: auth(blocked.token) })).statusCode).toBe(404);
  });

  it('limits how many plans one person can host', async () => {
    const host = await createPerson(t, woman(place()));
    for (let i = 0; i < 5; i++) expect((await create(host, { title: `Plan number ${i}` })).statusCode).toBe(201);
    expect((await create(host, { title: 'One more' })).json().error.code).toBe('too_many_plans');
    // And how many a day (with the real limits, not the relaxed test ones).
    const strict = await createTestContext({ rateLimitScale: 1 });
    try {
      const p = await createPerson(strict, woman(place()));
      for (let i = 0; i < 3; i++) {
        const res = await strict.app.inject({
          method: 'POST',
          url: '/v1/irl/plans',
          headers: auth(p.token),
          payload: { title: `Plan ${i}`, startsAt: soon(24), area: null, address: 'Somewhere 1', cap: 4, vibe: 'chill', audience: 'both' },
        });
        expect(res.statusCode).toBe(201);
      }
      const fourth = await strict.app.inject({
        method: 'POST',
        url: '/v1/irl/plans',
        headers: auth(p.token),
        payload: { title: 'Plan 4', startsAt: soon(24), area: null, address: 'Somewhere 1', cap: 4, vibe: 'chill', audience: 'both' },
      });
      expect(fourth.statusCode).toBe(429);
    } finally {
      await strict.close();
    }
  });
});

describe('Place search', () => {
  it('finds areas by name, sending only the words and the country', async () => {
    const p = await createPerson(t, { ...woman(place()), countryCode: 'GB' });
    const res = json<PlaceSearchDto>(await t.app.inject({ method: 'GET', url: '/v1/places?q=Shoreditch', headers: auth(p.token) }));
    expect(res.places[0]!.label).toContain('Shoreditch');
    expect(res.attribution).toBe('© OpenStreetMap contributors (ODbL)');
    expect(places.searches.at(-1)).toEqual({ query: 'Shoreditch', countryCode: 'GB' });
    expect((await t.app.inject({ method: 'GET', url: '/v1/places?q=a', headers: auth(p.token) })).statusCode).toBe(400);
  });

  it('says so when the service is down or not set up', async () => {
    const p = await createPerson(t, woman(place()));
    const original = places.searchAreas.bind(places);
    places.searchAreas = async () => {
      throw new PlacesUnavailableError('down');
    };
    try {
      const res = await t.app.inject({ method: 'GET', url: '/v1/places?q=Hackney', headers: auth(p.token) });
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe('places_unavailable');
    } finally {
      places.searchAreas = original;
    }
    const bare = await createTestContext();
    try {
      const q = await createPerson(bare, woman(place()));
      expect((await bare.app.inject({ method: 'GET', url: '/v1/places?q=Hackney', headers: auth(q.token) })).statusCode).toBe(404);
    } finally {
      await bare.close();
    }
  });
});
