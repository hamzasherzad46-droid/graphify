/**
 * "What's near me?": the closest café, food, shop, cash machine and so on, read straight from the
 * map's own street data. Nothing is searched online, so it's instant and has no limits.
 */
import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import { boxAround, type Place } from './campus';
import { placesAround, type LatLon, type MapPlace } from './walk';

type IconName = ComponentProps<typeof Ionicons>['name'];

export interface NearbyKind {
  /** The chip's label. */
  label: string;
  /** One of them, in a sentence: "Closest café". */
  one: string;
  /** Several, in a heading: "Cafés". */
  many: string;
  icon: IconName;
  is: (p: MapPlace) => boolean;
}

export const NEARBY: NearbyKind[] = [
  { label: 'Café', one: 'café', many: 'Cafés', icon: 'cafe-outline', is: (p) => p.cls === 'cafe' },
  { label: 'Food', one: 'place to eat', many: 'Places to eat', icon: 'fast-food-outline', is: (p) => p.cls === 'fast_food' || p.cls === 'restaurant' },
  {
    label: 'Shop',
    one: 'shop',
    many: 'Food shops',
    icon: 'cart-outline',
    is: (p) => p.cls === 'grocery' || (p.cls === 'shop' && (p.sub === 'convenience' || p.sub === 'supermarket')),
  },
  { label: 'Library', one: 'library', many: 'Libraries', icon: 'library-outline', is: (p) => p.cls === 'library' && p.sub === 'library' },
  { label: 'Cash machine', one: 'cash machine', many: 'Cash machines', icon: 'card-outline', is: (p) => p.cls === 'atm' },
  { label: 'Pharmacy', one: 'pharmacy', many: 'Pharmacies', icon: 'medkit-outline', is: (p) => p.cls === 'pharmacy' },
  { label: 'Bus stop', one: 'bus stop', many: 'Bus stops', icon: 'bus-outline', is: (p) => p.sub === 'bus_stop' },
  { label: 'Sports centre', one: 'sports centre', many: 'Sports centres', icon: 'barbell-outline', is: (p) => p.sub === 'sports_centre' },
];

/** How far to look: a 20-minute walk. */
export const NEARBY_METRES = 1500;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What a place is, in a word or two. */
const WHAT: Record<string, string> = {
  cafe: 'Café',
  restaurant: 'Restaurant',
  fast_food: 'Fast food',
  food_court: 'Food court',
  supermarket: 'Supermarket',
  convenience: 'Convenience store',
  grocery: 'Food shop',
  atm: 'Cash machine',
  library: 'Library',
  pharmacy: 'Pharmacy',
  bus_stop: 'Bus stop',
  sports_centre: 'Sports centre',
};
const whatIs = (p: MapPlace, kind: NearbyKind) => WHAT[p.sub] ?? WHAT[p.cls] ?? capital(kind.one);

/** A name to show: bus stops lose the area in front ("Chorlton upon Medlock, Oxford Road" → "Oxford Road"). */
function nameOf(p: MapPlace, kind: NearbyKind) {
  let name = p.name.trim();
  if (!name) return whatIs(p, kind);
  if (p.sub === 'bus_stop' && name.includes(', ')) name = name.slice(name.indexOf(', ') + 2);
  return name;
}

/** The closest few of one kind, nearest first. The same place drawn twice (a shop and its building) counts once. */
export async function closest(at: LatLon, kind: NearbyKind, count = 6): Promise<(Place & { metres: number })[]> {
  const out: (Place & { metres: number })[] = [];
  for (const p of await placesAround(at, NEARBY_METRES)) {
    if (!kind.is(p)) continue;
    const name = nameOf(p, kind);
    // Bus stops on both sides of a road share a name; so do a shop's door and its building. Show the nearer one.
    const twin = out.some((o) => o.name.toLowerCase() === name.toLowerCase() && near(o.pin, p.pin, 150));
    if (twin) continue;
    out.push({ name, detail: whatIs(p, kind), pin: p.pin, box: boxAround(p.pin, 0.35), nearby: true, metres: p.metres });
    if (out.length >= count) break;
  }
  return out;
}

function near(a: LatLon, b: LatLon, metres: number) {
  const dy = (a[0] - b[0]) * 111320;
  const dx = (a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot(dx, dy) < metres;
}
