import type { Queryable } from '../db';
import { cacheGet, cachePut } from '../places/cache';
import { geohash } from './geohash';

/** One event, as UNDO lists it. */
export interface EventListing {
  /** The provider's own id. */
  id: string;
  name: string;
  url: string;
  imageUrl: string | null;
  localDate: string;
  localTime: string | null;
  venue: string | null;
  city: string | null;
  distanceKm: number | null;
  genre: string | null;
}

export type EventsWhere = { lat: number; lng: number; radiusKm: number } | { city: string; countryCode: string };

/** Where IRL event listings come from. Ticketmaster in production code; a stand-in in tests. */
export interface EventsProvider {
  readonly provider: 'ticketmaster';
  /** Music events (concerts, club nights, festivals) in the next 30 days, soonest first. */
  search(where: EventsWhere): Promise<EventListing[]>;
  /** One event by its id, or null when there is no such event. */
  byId(id: string): Promise<EventListing | null>;
}

export class EventsUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EventsUnavailableError';
  }
}

type FetchLike = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/** Ticketmaster allows 5 requests a second per key; stay under it. */
const SPACING_MS = 250;
const SEARCH_CACHE_SECONDS = 15 * 60;
/** Event details are kept a day at most (Ticketmaster's terms allow "reasonable periods"). */
const EVENT_CACHE_SECONDS = 24 * 3600;
const DAYS_AHEAD = 30;
export const EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** "2026-12-10T22:00:00Z": Ticketmaster wants whole seconds. */
function tmTime(d: Date): string {
  return `${d.toISOString().slice(0, 19)}Z`;
}

/** A landscape picture about 640 to 1024 pixels wide, preferring the event's own over a fallback. */
function pickImage(images: unknown[]): string | null {
  const candidates = images
    .map(obj)
    .map((i) => ({ url: str(i.url), ratio: str(i.ratio), width: typeof i.width === 'number' ? i.width : 0, fallback: i.fallback === true }))
    .filter((i): i is { url: string; ratio: string | null; width: number; fallback: boolean } => !!i.url && i.url.startsWith('https://'));
  if (!candidates.length) return null;
  const score = (i: { ratio: string | null; width: number; fallback: boolean }) =>
    (i.fallback ? 1000 : 0) + (i.ratio === '16_9' ? 0 : 100) + Math.abs(i.width - 800) / 100;
  return candidates.sort((a, b) => score(a) - score(b))[0]!.url;
}

/** Reads one event from Ticketmaster's answer; null when it lacks what UNDO needs to show it. */
export function listingFrom(raw: unknown): EventListing | null {
  const e = obj(raw);
  const id = str(e.id);
  const name = str(e.name);
  const url = str(e.url);
  const start = obj(obj(e.dates).start);
  const localDate = str(start.localDate);
  if (!id || !EVENT_ID_PATTERN.test(id) || !name || !url || !url.startsWith('https://') || !localDate || !/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    return null;
  }
  const time = str(start.localTime);
  const venue = obj(arr(obj(e._embedded).venues)[0]);
  const classification = obj(arr(e.classifications)[0]);
  const genre = str(obj(classification.genre).name) ?? str(obj(classification.segment).name);
  const distance = typeof e.distance === 'number' && Number.isFinite(e.distance) ? e.distance : null;
  return {
    id,
    name: name.slice(0, 200),
    url,
    imageUrl: pickImage(arr(e.images)),
    localDate,
    localTime: time && /^\d{2}:\d{2}/.test(time) ? time.slice(0, 5) : null,
    venue: str(venue.name),
    city: str(obj(venue.city).name),
    distanceKm: distance === null ? null : Math.round(distance * 10) / 10,
    genre: genre && genre !== 'Undefined' ? genre : null,
  };
}

/**
 * The Ticketmaster Discovery API (v2). Called only when someone opens the events list or marks an
 * event (never in the background), with answers cached briefly. Its terms restrict commercial use
 * (docs/05-partnerships.md).
 */
export class TicketmasterEvents implements EventsProvider {
  readonly provider = 'ticketmaster' as const;
  private nextSlot = 0;
  private readonly fetchImpl: FetchLike;

  constructor(
    private readonly options: { apiKey: string; apiBase: string; db: Queryable; fetch?: FetchLike },
  ) {
    this.fetchImpl = options.fetch ?? (fetch as unknown as FetchLike);
  }

  private async get(path: string, params: URLSearchParams): Promise<{ status: number; body: unknown }> {
    const now = Date.now();
    const start = Math.max(now, this.nextSlot);
    if (start - now > 5000) throw new EventsUnavailableError('Event listings are busy.');
    this.nextSlot = start + SPACING_MS;
    if (start > now) await sleep(start - now);
    params.set('apikey', this.options.apiKey);
    try {
      const res = await this.fetchImpl(`${this.options.apiBase}${path}?${params}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 404) return { status: 404, body: null };
      if (!res.ok) throw new EventsUnavailableError(`Ticketmaster answered ${res.status}.`);
      return { status: res.status, body: await res.json() };
    } catch (err) {
      if (err instanceof EventsUnavailableError) throw err;
      throw new EventsUnavailableError('Ticketmaster didn’t answer.');
    }
  }

  async search(where: EventsWhere): Promise<EventListing[]> {
    const now = new Date();
    const params = new URLSearchParams({
      classificationName: 'music',
      sort: 'date,asc',
      size: '50',
      startDateTime: tmTime(now),
      endDateTime: tmTime(new Date(now.getTime() + DAYS_AHEAD * 86_400_000)),
      locale: '*',
    });
    let key: string;
    if ('lat' in where) {
      const hash = geohash(where.lat, where.lng, 6);
      params.set('geoPoint', hash);
      params.set('radius', String(where.radiusKm));
      params.set('unit', 'km');
      key = `tm:search:${hash}:${where.radiusKm}`;
    } else {
      params.set('city', where.city);
      params.set('countryCode', where.countryCode.toUpperCase());
      key = `tm:search:${where.countryCode.toLowerCase()}:${where.city.toLowerCase()}`;
    }
    const cached = await cacheGet<EventListing[]>(this.options.db, key, SEARCH_CACHE_SECONDS);
    if (cached) return cached;
    const { body } = await this.get('/discovery/v2/events.json', params);
    const events = arr(obj(obj(body)._embedded).events)
      .map(listingFrom)
      .filter((e): e is EventListing => e !== null);
    await cachePut(this.options.db, key, events);
    for (const e of events) await cachePut(this.options.db, `tm:event:${e.id}`, e);
    return events;
  }

  async byId(id: string): Promise<EventListing | null> {
    if (!EVENT_ID_PATTERN.test(id)) return null;
    const cached = await cacheGet<EventListing>(this.options.db, `tm:event:${id}`, EVENT_CACHE_SECONDS);
    if (cached) return cached;
    const { status, body } = await this.get(`/discovery/v2/events/${encodeURIComponent(id)}.json`, new URLSearchParams({ locale: '*' }));
    if (status === 404) return null;
    const listing = listingFrom(body);
    if (listing) await cachePut(this.options.db, `tm:event:${id}`, listing);
    return listing;
  }
}

/** Cached event content is dropped after a day (search answers after 15 minutes are simply not used). */
export async function pruneEventCache(db: Queryable): Promise<void> {
  await db.query(`delete from external_cache where key like 'tm:%' and fetched_at < now() - interval '1 day'`);
}
