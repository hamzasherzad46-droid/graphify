import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers';
import { OsmPlaces, areaLabel, venuesFromOverpass } from '../src/places/osm';
import { PlacesUnavailableError } from '../src/places/provider';
import { EventsUnavailableError, TicketmasterEvents, listingFrom } from '../src/irl/ticketmaster';
import { geohash } from '../src/irl/geohash';

// These check how UNDO talks to OpenStreetMap and Ticketmaster, using recorded-style answers
// written by hand from the services' documentation. Nothing here calls the real services.

let t: TestContext;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

interface Call {
  url: string;
  init: { method?: string; headers: Record<string, string>; body?: string };
  at: number;
}
function fakeFetch(answer: (call: Call) => { status?: number; body: unknown } | Error) {
  const calls: Call[] = [];
  const fn = async (url: string, init: Call['init']) => {
    const call = { url, init, at: Date.now() };
    calls.push(call);
    const a = answer(call);
    if (a instanceof Error) throw a;
    const status = a.status ?? 200;
    return { ok: status >= 200 && status < 300, status, json: async () => a.body };
  };
  return { fn, calls };
}

const UA = 'UNDO/0.1 (+https://example.test)';

describe('OpenStreetMap: area search (Nominatim)', () => {
  it('shortens names to the first three parts, without repeats', () => {
    expect(areaLabel('Shoreditch, London Borough of Hackney, London, Greater London, England, United Kingdom')).toBe(
      'Shoreditch, London Borough of Hackney, London',
    );
    expect(areaLabel('Paris, Paris, Île-de-France, France')).toBe('Paris, Île-de-France, France');
    expect(areaLabel(`${'A'.repeat(70)}, ${'B'.repeat(30)}`).length).toBeLessThanOrEqual(80);
  });

  it('asks politely: identified, one country, no personal data, and at most once a second', async () => {
    const q = `Hackney ${randomUUID().slice(0, 8)}`;
    const { fn, calls } = fakeFetch(() => ({
      body: [
        { lat: '51.5450', lon: '-0.0553', display_name: 'Hackney, London Borough of Hackney, London, England, United Kingdom' },
        { lat: '51.5450', lon: '-0.0553', display_name: 'Hackney, London Borough of Hackney, London, England' }, // same label
        { lat: 'nope', lon: '1', display_name: 'Broken' },
      ],
    }));
    const osm = new OsmPlaces({ nominatimUrl: 'https://nominatim.example/', overpassUrls: [], userAgent: UA, db: t.pool, fetch: fn });
    expect(osm.search).toBe(true);
    expect(osm.venues).toBe(false);
    const found = await osm.searchAreas(`  ${q}  `, 'GB');
    expect(found).toEqual([{ label: 'Hackney, London Borough of Hackney, London', lat: 51.545, lng: -0.0553 }]);
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe('https://nominatim.example/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({ q, format: 'jsonv2', limit: '6', layer: 'address', countrycodes: 'gb' });
    expect(calls[0]!.init.headers['user-agent']).toBe(UA);

    // The same search again comes from the cache.
    expect(await osm.searchAreas(q.toUpperCase(), 'gb')).toEqual(found);
    expect(calls).toHaveLength(1);

    // Two new searches back to back are spaced out.
    await osm.searchAreas(`${q} one`, null);
    await osm.searchAreas(`${q} two`, null);
    expect(calls).toHaveLength(3);
    expect(calls[2]!.at - calls[1]!.at).toBeGreaterThanOrEqual(1050);
    expect(new URL(calls[2]!.url).searchParams.has('countrycodes')).toBe(false);
  });

  it('reports a failure instead of pretending', async () => {
    const down = new OsmPlaces({
      nominatimUrl: 'https://nominatim.example',
      overpassUrls: [],
      userAgent: UA,
      db: t.pool,
      fetch: fakeFetch(() => ({ status: 429, body: null })).fn,
    });
    await expect(down.searchAreas(`x ${randomUUID()}`, null)).rejects.toBeInstanceOf(PlacesUnavailableError);
    const broken = new OsmPlaces({
      nominatimUrl: 'https://nominatim.example',
      overpassUrls: [],
      userAgent: UA,
      db: t.pool,
      fetch: fakeFetch(() => new Error('socket hang up')).fn,
    });
    await expect(broken.searchAreas(`y ${randomUUID()}`, null)).rejects.toBeInstanceOf(PlacesUnavailableError);
  });
});

describe('OpenStreetMap: public venues (Overpass)', () => {
  const elements = [
    { type: 'node', id: 1, lat: 51.5205, lon: -0.0801, tags: { amenity: 'cafe', name: 'Far Café' } },
    { type: 'way', id: 2, center: { lat: 51.5201, lon: -0.0800 }, tags: { amenity: 'cafe', name: 'Near Café', 'addr:housenumber': '5', 'addr:street': 'High Street', 'addr:postcode': 'E1 6AA' } },
    { type: 'node', id: 3, lat: 51.5201, lon: -0.08, tags: { amenity: 'cafe', name: 'near café' } }, // duplicate
    { type: 'node', id: 4, lat: 51.52, lon: -0.08, tags: { amenity: 'cafe' } }, // no name
    { type: 'node', id: 5, lat: 51.52, lon: -0.08, tags: { shop: 'bakery', name: 'Not a venue type' } },
    { type: 'area', id: 6, lat: 51.52, lon: -0.08, tags: { amenity: 'cafe', name: 'Odd type' } },
  ];

  it('keeps named public places, nearest first, with an OpenStreetMap link', () => {
    const venues = venuesFromOverpass(elements, 51.52, -0.08);
    expect(venues).toEqual([
      { name: 'Near Café', kind: 'Café', lat: 51.5201, lng: -0.08, address: '5 High Street, E1 6AA', mapUrl: 'https://www.openstreetmap.org/way/2' },
      { name: 'Far Café', kind: 'Café', lat: 51.5205, lng: -0.0801, address: null, mapUrl: 'https://www.openstreetmap.org/node/1' },
    ]);
  });

  it('looks close first, then wider, and caches the answer', async () => {
    let n = 0;
    const { fn, calls } = fakeFetch(() => {
      n += 1;
      return { body: { elements: n === 1 ? [] : elements } };
    });
    const osm = new OsmPlaces({ nominatimUrl: null, overpassUrls: ['https://overpass.example/api/interpreter'], userAgent: UA, db: t.pool, fetch: fn });
    const lat = 10 + Math.random();
    const venues = await osm.venuesNear(lat, 20, 'coffee');
    expect(venues).toHaveLength(2);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.init.method).toBe('POST');
    expect(calls[0]!.init.headers['user-agent']).toBe(UA);
    const first = new URLSearchParams(calls[0]!.init.body).get('data')!;
    expect(first).toContain('nwr["amenity"="cafe"]["name"]["access"!~"^(private|no)$"](around:800,');
    expect(first).toContain('out center tags 150;');
    expect(new URLSearchParams(calls[1]!.init.body).get('data')).toContain('(around:2500,');
    await osm.venuesNear(lat, 20, 'coffee');
    expect(calls).toHaveLength(2);
    // Other vibes look for other places.
    await osm.venuesNear(lat, 20, 'culture');
    const culture = new URLSearchParams(calls[2]!.init.body).get('data')!;
    expect(culture).toContain('["tourism"~"^(museum|gallery)$"]');
    expect(culture).toContain('["amenity"="arts_centre"]');
  });

  it('asks the next server when one doesn’t answer, and starts with the one that did next time', async () => {
    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    const { fn, calls } = fakeFetch((call) => {
      if (call.url.startsWith('https://slow.example')) return timeout;
      if (call.url.startsWith('https://busy.example')) return { body: { elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 21 seconds.' } };
      return { body: { elements } };
    });
    const osm = new OsmPlaces({
      nominatimUrl: null,
      overpassUrls: ['https://slow.example/api/interpreter', 'https://busy.example/api/interpreter', 'https://ok.example/api/interpreter'],
      userAgent: UA,
      db: t.pool,
      fetch: fn,
    });
    expect(await osm.venuesNear(30 + Math.random(), 20, 'coffee')).toHaveLength(2);
    expect(calls.map((c) => new URL(c.url).host)).toEqual(['slow.example', 'busy.example', 'ok.example']);
    await osm.venuesNear(-30 - Math.random(), 20, 'coffee');
    expect(calls.slice(3).map((c) => new URL(c.url).host)).toEqual(['ok.example']);
  });

  it('says why every server failed', async () => {
    const refused = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    const osm = new OsmPlaces({
      nominatimUrl: null,
      overpassUrls: ['https://a.example/api/interpreter', 'https://b.example/api/interpreter'],
      userAgent: UA,
      db: t.pool,
      fetch: fakeFetch((call) => (call.url.startsWith('https://a.') ? refused : { status: 429, body: null })).fn,
    });
    await expect(osm.venuesNear(40 + Math.random(), 5, 'walk')).rejects.toThrow('a.example failed (ECONNREFUSED); b.example answered 429');
  });

  it('reports a failure instead of pretending', async () => {
    const osm = new OsmPlaces({
      nominatimUrl: null,
      overpassUrls: ['https://overpass.example/api/interpreter'],
      userAgent: UA,
      db: t.pool,
      fetch: fakeFetch(() => ({ status: 504, body: null })).fn,
    });
    await expect(osm.venuesNear(-10 - Math.random(), 5, 'walk')).rejects.toBeInstanceOf(PlacesUnavailableError);
  });
});

describe('Ticketmaster Discovery API', () => {
  const event = {
    id: 'G5vYZ9xyzAbc1',
    name: 'Late Night Techno',
    url: 'https://www.ticketmaster.co.uk/late-night-techno/event/1F005F',
    images: [
      { ratio: '3_2', url: 'https://s1.ticketm.net/a.jpg', width: 640, height: 427, fallback: false },
      { ratio: '16_9', url: 'https://s1.ticketm.net/b.jpg', width: 1024, height: 576, fallback: false },
      { ratio: '16_9', url: 'https://s1.ticketm.net/fallback.jpg', width: 800, height: 450, fallback: true },
    ],
    dates: { start: { localDate: '2026-12-19', localTime: '23:00:00', dateTime: '2026-12-19T23:00:00Z' } },
    classifications: [{ segment: { name: 'Music' }, genre: { name: 'Dance/Electronic' } }],
    distance: 3.14,
    _embedded: { venues: [{ name: 'Warehouse 9', city: { name: 'London' }, location: { latitude: '51.5', longitude: '-0.1' } }] },
  };

  it('reads an event, and skips ones missing what UNDO needs', () => {
    expect(listingFrom(event)).toEqual({
      id: 'G5vYZ9xyzAbc1',
      name: 'Late Night Techno',
      url: 'https://www.ticketmaster.co.uk/late-night-techno/event/1F005F',
      imageUrl: 'https://s1.ticketm.net/b.jpg',
      localDate: '2026-12-19',
      localTime: '23:00',
      venue: 'Warehouse 9',
      city: 'London',
      distanceKm: 3.1,
      genre: 'Dance/Electronic',
    });
    expect(listingFrom({ ...event, url: 'http://insecure.example' })).toBeNull();
    expect(listingFrom({ ...event, dates: { start: { dateTBD: true } } })).toBeNull();
    expect(listingFrom({ ...event, id: '../../etc' })).toBeNull();
    expect(listingFrom({ ...event, classifications: [{ segment: { name: 'Music' }, genre: { name: 'Undefined' } }] })!.genre).toBeNull();
    expect(listingFrom(null)).toBeNull();
  });

  it('searches music in the next 30 days around a geohash, and caches', async () => {
    const { fn, calls } = fakeFetch(() => ({ body: { _embedded: { events: [event, { broken: true }] }, page: { totalElements: 2 } } }));
    const tm = new TicketmasterEvents({ apiKey: 'test-key-123', apiBase: 'https://app.ticketmaster.example', db: t.pool, fetch: fn });
    const lat = 51 + Math.random();
    const found = await tm.search({ lat, lng: -0.12, radiusKm: 25 });
    expect(found.map((e) => e.id)).toEqual(['G5vYZ9xyzAbc1']);
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe('https://app.ticketmaster.example/discovery/v2/events.json');
    const p = Object.fromEntries(url.searchParams);
    expect(p).toMatchObject({
      classificationName: 'music',
      sort: 'date,asc',
      size: '50',
      locale: '*',
      geoPoint: geohash(lat, -0.12, 6),
      radius: '25',
      unit: 'km',
      apikey: 'test-key-123',
    });
    expect(p.startDateTime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    const span = Date.parse(p.endDateTime!) - Date.parse(p.startDateTime!);
    expect(Math.round(span / 86_400_000)).toBe(30);

    await tm.search({ lat, lng: -0.12, radiusKm: 25 });
    expect(calls).toHaveLength(1);
    // Marking an event uses what the search already returned.
    expect((await tm.byId('G5vYZ9xyzAbc1'))?.name).toBe('Late Night Techno');
    expect(calls).toHaveLength(1);
  });

  it('searches by city when there is no location, and handles a missing event', async () => {
    const { fn, calls } = fakeFetch((call) => (call.url.includes('/events/') ? { status: 404, body: null } : { body: {} }));
    const tm = new TicketmasterEvents({ apiKey: 'test-key-123', apiBase: 'https://app.ticketmaster.example', db: t.pool, fetch: fn });
    const city = `Leeds ${randomUUID().slice(0, 6)}`;
    expect(await tm.search({ city, countryCode: 'gb' })).toEqual([]);
    const p = new URL(calls[0]!.url).searchParams;
    expect(p.get('city')).toBe(city);
    expect(p.get('countryCode')).toBe('GB');
    expect(p.has('geoPoint')).toBe(false);
    expect(await tm.byId(`Zmissing${randomUUID().slice(0, 6)}`)).toBeNull();
  });

  it('reports a failure instead of pretending', async () => {
    const tm = new TicketmasterEvents({
      apiKey: 'test-key-123',
      apiBase: 'https://app.ticketmaster.example',
      db: t.pool,
      fetch: fakeFetch(() => ({ status: 401, body: { fault: {} } })).fn,
    });
    await expect(tm.search({ lat: -33 - Math.random(), lng: 151, radiusKm: 25 })).rejects.toBeInstanceOf(EventsUnavailableError);
  });
});
