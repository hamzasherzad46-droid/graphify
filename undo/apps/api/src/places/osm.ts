import type { PlaceDto, VenueDto } from '@undo/shared';
import { haversineKm } from '@undo/shared';
import type { Queryable } from '../db';
import { cacheGet, cachePut } from './cache';
import { PlacesUnavailableError, type PlacesProvider, type VenueVibe } from './provider';

type FetchLike = (url: string, init: { method?: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export interface OsmOptions {
  /** Nominatim (area search), e.g. https://nominatim.openstreetmap.org; null switches search off. */
  nominatimUrl: string | null;
  /**
   * Overpass API interpreters (venues), tried in order until one answers, e.g.
   * https://overpass-api.de/api/interpreter; an empty list switches venues off.
   */
  overpassUrls: string[];
  /** Identifies UNDO to the services, as their usage policies require. Never anything about a member. */
  userAgent: string;
  db: Queryable;
  fetch?: FetchLike;
}

/** Nominatim's usage policy: at most one request a second from the whole application. */
const NOMINATIM_SPACING_MS = 1100;
/** Rather than queue people for long, tell them to try again. */
const NOMINATIM_MAX_WAIT_MS = 8000;
const AREA_CACHE_SECONDS = 30 * 86_400;
const VENUE_CACHE_SECONDS = 7 * 86_400;
/** Look this close first, then wider (metres). */
const VENUE_RADII = [800, 2500];

/** Overpass filters for each kind of first meet: named, public places only. */
const VENUE_FILTERS: Record<VenueVibe, string[]> = {
  coffee: ['["amenity"="cafe"]'],
  drinks: ['["amenity"~"^(bar|pub)$"]'],
  food: ['["amenity"="restaurant"]'],
  culture: ['["tourism"~"^(museum|gallery)$"]', '["amenity"="arts_centre"]'],
  walk: ['["leisure"="park"]'],
  casual: ['["amenity"~"^(bar|pub|cafe)$"]'],
};

/**
 * Nominatim's own words for the same places, used only when no Overpass server answers: with a
 * small bounded area, "[cafe]" returns a selection of cafés in it (its search documentation).
 */
const NOMINATIM_KEYWORDS: Record<VenueVibe, string[]> = {
  coffee: ['cafe'],
  drinks: ['pub', 'bar'],
  food: ['restaurant'],
  culture: ['museum', 'gallery'],
  walk: ['park'],
  casual: ['pub', 'bar', 'cafe'],
};

const KIND_LABELS: Record<string, string> = {
  'amenity=cafe': 'Café',
  'amenity=bar': 'Bar',
  'amenity=pub': 'Pub',
  'amenity=restaurant': 'Restaurant',
  'amenity=arts_centre': 'Arts centre',
  'tourism=museum': 'Museum',
  'tourism=gallery': 'Gallery',
  'leisure=park': 'Park',
};

interface NominatimResult {
  lat?: unknown;
  lon?: unknown;
  display_name?: unknown;
  osm_type?: unknown;
  osm_id?: unknown;
  category?: unknown;
  type?: unknown;
  name?: unknown;
  address?: Record<string, unknown>;
  extratags?: Record<string, unknown> | null;
}

interface OverpassElement {
  type?: unknown;
  id?: unknown;
  lat?: unknown;
  lon?: unknown;
  center?: { lat?: unknown; lon?: unknown };
  tags?: Record<string, unknown>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** "Shoreditch, London Borough of Hackney, London": the first three parts of the full name. */
export function areaLabel(displayName: string): string {
  const parts: string[] = [];
  for (const part of displayName.split(',').map((p) => p.trim()).filter(Boolean)) {
    if (!parts.includes(part)) parts.push(part);
    if (parts.length === 3) break;
  }
  const label = parts.join(', ');
  return label.length > 80 ? `${label.slice(0, 79).trimEnd()}…` : label;
}

/** Turns Overpass elements into venues, nearest to the point first. */
export function venuesFromOverpass(elements: OverpassElement[], lat: number, lng: number): VenueDto[] {
  const out: Array<VenueDto & { km: number }> = [];
  const seen = new Set<string>();
  for (const el of elements) {
    const type = str(el.type);
    const id = num(el.id);
    const tags = el.tags ?? {};
    const name = str(tags.name);
    const vLat = num(el.lat) ?? num(el.center?.lat);
    const vLng = num(el.lon) ?? num(el.center?.lon);
    if (!type || id === null || !name || vLat === null || vLng === null) continue;
    if (!['node', 'way', 'relation'].includes(type)) continue;
    const kindKey = ['amenity', 'tourism', 'leisure']
      .map((k) => (str(tags[k]) ? `${k}=${str(tags[k])}` : null))
      .find((k) => k !== null && KIND_LABELS[k]);
    if (!kindKey) continue;
    const key = `${name.toLowerCase()}|${vLat.toFixed(4)}|${vLng.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const street = [str(tags['addr:housenumber']), str(tags['addr:street'])].filter(Boolean).join(' ');
    const address = street ? [street, str(tags['addr:postcode'])].filter(Boolean).join(', ') : null;
    out.push({
      name: name.slice(0, 120),
      kind: KIND_LABELS[kindKey]!,
      lat: vLat,
      lng: vLng,
      address: address ? address.slice(0, 160) : null,
      mapUrl: `https://www.openstreetmap.org/${type}/${id}`,
      km: haversineKm(lat, lng, vLat, vLng),
    });
  }
  out.sort((a, b) => a.km - b.km);
  return out.slice(0, 10).map(({ km: _km, ...v }) => v);
}

/** Turns Nominatim place results into venues, with the same rules as Overpass ones. */
export function venuesFromNominatim(results: NominatimResult[], lat: number, lng: number): VenueDto[] {
  const elements: OverpassElement[] = [];
  for (const r of results) {
    const category = str(r.category);
    const type = str(r.type);
    const access = str(r.extratags?.access);
    if (!category || !type || (access && /^(private|no)$/.test(access))) continue;
    elements.push({
      type: r.osm_type,
      id: r.osm_id,
      lat: r.lat,
      lon: r.lon,
      tags: {
        name: r.name,
        [category]: type,
        'addr:housenumber': r.address?.house_number,
        'addr:street': r.address?.road,
        'addr:postcode': r.address?.postcode,
      },
    });
  }
  return venuesFromOverpass(elements, lat, lng);
}

/** How long one Overpass server gets before the next one is tried. */
const OVERPASS_TIMEOUT_MS = 25_000;

/**
 * OpenStreetMap data through Nominatim (area search) and Overpass (venues). Both are free services
 * with usage policies: Nominatim allows at most one request a second for the whole
 * application and no searching as people type, and both want results cached and the application
 * identified. Both addresses can be changed in the configuration (for a paid provider or UNDO's own
 * server) without an app update. Data © OpenStreetMap contributors, under the ODbL.
 */
export class OsmPlaces implements PlacesProvider {
  readonly search: boolean;
  readonly venues: boolean;
  private nextNominatimSlot = 0;
  /** The Overpass server that answered last is asked first next time. */
  private overpassFirst = 0;
  private readonly fetchImpl: FetchLike;

  constructor(private readonly options: OsmOptions) {
    this.search = options.nominatimUrl !== null;
    this.venues = options.overpassUrls.length > 0;
    this.fetchImpl = options.fetch ?? (fetch as unknown as FetchLike);
  }

  private async nominatimTurn(): Promise<void> {
    const now = Date.now();
    const start = Math.max(now, this.nextNominatimSlot);
    if (start - now > NOMINATIM_MAX_WAIT_MS) {
      throw new PlacesUnavailableError('Place search is busy. Try again in a few seconds.');
    }
    this.nextNominatimSlot = start + NOMINATIM_SPACING_MS;
    if (start > now) await sleep(start - now);
  }

  async searchAreas(query: string, countryCode: string | null): Promise<PlaceDto[]> {
    if (!this.options.nominatimUrl) return [];
    const q = query.trim().replace(/\s+/g, ' ');
    const cc = countryCode && /^[A-Za-z]{2}$/.test(countryCode) ? countryCode.toLowerCase() : null;
    const key = `area:${cc ?? '*'}:${q.toLowerCase()}`;
    const cached = await cacheGet<PlaceDto[]>(this.options.db, key, AREA_CACHE_SECONDS);
    if (cached) return cached;

    await this.nominatimTurn();
    const params = new URLSearchParams({ q, format: 'jsonv2', limit: '6', layer: 'address' });
    if (cc) params.set('countrycodes', cc);
    let body: unknown;
    try {
      const res = await this.fetchImpl(`${this.options.nominatimUrl.replace(/\/+$/, '')}/search?${params}`, {
        headers: { 'user-agent': this.options.userAgent, accept: 'application/json', 'accept-language': 'en' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new PlacesUnavailableError(`Place search answered ${res.status}.`);
      body = await res.json();
    } catch (err) {
      if (err instanceof PlacesUnavailableError) throw err;
      throw new PlacesUnavailableError('Place search didn’t answer.');
    }
    if (!Array.isArray(body)) throw new PlacesUnavailableError('Place search answered with something unexpected.');
    const places: PlaceDto[] = [];
    for (const r of body as NominatimResult[]) {
      const lat = num(r.lat);
      const lng = num(r.lon);
      const name = str(r.display_name);
      if (lat === null || lng === null || !name || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
      const label = areaLabel(name);
      if (places.some((p) => p.label === label)) continue;
      places.push({ label, lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 });
    }
    await cachePut(this.options.db, key, places);
    return places;
  }

  async venuesNear(lat: number, lng: number, vibe: VenueVibe, onFallback?: (why: string) => void): Promise<VenueDto[]> {
    if (!this.venues) return [];
    const key = `venues:${vibe}:${lat.toFixed(3)},${lng.toFixed(3)}`;
    const cached = await cacheGet<VenueDto[]>(this.options.db, key, VENUE_CACHE_SECONDS);
    if (cached) return cached;

    let venues: VenueDto[];
    try {
      venues = await this.overpassVenues(lat, lng, vibe);
    } catch (err) {
      if (!(err instanceof PlacesUnavailableError) || !this.options.nominatimUrl) throw err;
      // No Overpass server answered: ask Nominatim for a few places of the same kind instead.
      try {
        venues = await this.nominatimVenues(lat, lng, vibe);
        onFallback?.(err.message);
      } catch (second) {
        if (!(second instanceof PlacesUnavailableError)) throw second;
        throw new PlacesUnavailableError(`${err.message} Nominatim: ${second.message}`);
      }
    }
    await cachePut(this.options.db, key, venues);
    return venues;
  }

  private async overpassVenues(lat: number, lng: number, vibe: VenueVibe): Promise<VenueDto[]> {
    let venues: VenueDto[] = [];
    for (const radius of VENUE_RADII) {
      const parts = VENUE_FILTERS[vibe]
        .map((f) => `nwr${f}["name"]["access"!~"^(private|no)$"](around:${radius},${lat.toFixed(5)},${lng.toFixed(5)});`)
        .join('');
      const query = `[out:json][timeout:20];(${parts});out center tags 150;`;
      const body = await this.overpass(query);
      const elements = (body as { elements?: unknown }).elements;
      if (!Array.isArray(elements)) throw new PlacesUnavailableError('Venue search answered with something unexpected.');
      venues = venuesFromOverpass(elements as OverpassElement[], lat, lng);
      if (venues.length) break;
    }
    return venues;
  }

  /** One request per kind of place and area size, spaced like every Nominatim request. */
  private async nominatimVenues(lat: number, lng: number, vibe: VenueVibe): Promise<VenueDto[]> {
    for (const radius of VENUE_RADII) {
      const dLat = radius / 111_320;
      const dLng = radius / (111_320 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
      const viewbox = [lng - dLng, lat + dLat, lng + dLng, lat - dLat].map((v) => v.toFixed(5)).join(',');
      for (const keyword of NOMINATIM_KEYWORDS[vibe]) {
        await this.nominatimTurn();
        const params = new URLSearchParams({
          q: `[${keyword}]`,
          format: 'jsonv2',
          viewbox,
          bounded: '1',
          limit: '20',
          addressdetails: '1',
          extratags: '1',
        });
        let body: unknown;
        try {
          const res = await this.fetchImpl(`${this.options.nominatimUrl!.replace(/\/+$/, '')}/search?${params}`, {
            headers: { 'user-agent': this.options.userAgent, accept: 'application/json', 'accept-language': 'en' },
            signal: AbortSignal.timeout(10_000),
          });
          if (!res.ok) throw new PlacesUnavailableError(`answered ${res.status}`);
          body = await res.json();
        } catch (err) {
          if (err instanceof PlacesUnavailableError) throw err;
          throw new PlacesUnavailableError(whyFailed(err));
        }
        if (!Array.isArray(body)) throw new PlacesUnavailableError('answered with something unexpected');
        const venues = venuesFromNominatim(body as NominatimResult[], lat, lng);
        if (venues.length) return venues;
      }
    }
    return [];
  }

  /** Asks each Overpass server in turn until one answers; says why each one didn't. */
  private async overpass(query: string): Promise<unknown> {
    const urls = this.options.overpassUrls;
    const problems: string[] = [];
    for (let i = 0; i < urls.length; i += 1) {
      const index = (this.overpassFirst + i) % urls.length;
      const url = urls[index]!;
      try {
        const res = await this.fetchImpl(url, {
          method: 'POST',
          headers: {
            'user-agent': this.options.userAgent,
            accept: 'application/json',
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ data: query }).toString(),
          signal: AbortSignal.timeout(OVERPASS_TIMEOUT_MS),
        });
        if (!res.ok) {
          problems.push(`${hostOf(url)} answered ${res.status}`);
          continue;
        }
        const body = await res.json();
        // A busy server can answer 200 with an error remark and no results: not the same as none nearby.
        const remark = (body as { remark?: unknown } | null)?.remark;
        if (typeof remark === 'string' && /runtime error|timed out|out of memory/i.test(remark)) {
          problems.push(`${hostOf(url)} ran out of time`);
          continue;
        }
        this.overpassFirst = index;
        return body;
      } catch (err) {
        problems.push(`${hostOf(url)} ${whyFailed(err)}`);
      }
    }
    throw new PlacesUnavailableError(`Venue search didn’t answer (${problems.join('; ')}).`);
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'server';
  }
}

/** A short reason for the log: a timeout, or the network error's code. Never anything about a member. */
function whyFailed(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return 'didn’t answer in time';
    const cause = (err as { cause?: { code?: unknown; message?: unknown } }).cause;
    if (cause && typeof cause.code === 'string') return `failed (${cause.code})`;
    if (err instanceof SyntaxError) return 'sent something that isn’t JSON';
    return `failed (${err.name})`;
  }
  return 'failed';
}
