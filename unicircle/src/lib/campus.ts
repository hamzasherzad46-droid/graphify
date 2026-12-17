/**
 * The Campus map: finding the student's campus, searching for buildings on it, and handing off to a
 * maps app for directions. Maps and search come from OpenStreetMap. Search runs only when the student
 * presses search (never on each keystroke), as OpenStreetMap's search service asks.
 */
import { Platform } from 'react-native';
import { CAMPUSES, type CampusPlace } from '@/data/campuses';

export type Box = CampusPlace['box'];
export interface Place {
  name: string;
  detail?: string;
  box: Box;
  pin: [number, number];
  /** A café, shop or stop near campus, rather than a building that could be the campus. */
  nearby?: boolean;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Other names students type for universities in the list. */
const ALIASES: Record<string, string> = {
  'brunel university of london': 'Brunel University London',
  brunel: 'Brunel University London',
  'university of lancashire': 'University of Central Lancashire',
  uclan: 'University of Central Lancashire',
  lse: 'London School of Economics',
  'london school of economics and political science': 'London School of Economics',
  ucl: 'University College London',
  kcl: 'King’s College London',
  "kings college london": 'King’s College London',
  qmul: 'Queen Mary University of London',
  'queen mary': 'Queen Mary University of London',
  'city university of london': 'City St George’s, University of London',
  'city university': 'City St George’s, University of London',
  uwe: 'University of the West of England',
  'uwe bristol': 'University of the West of England',
  mmu: 'Manchester Metropolitan University',
  'manchester met': 'Manchester Metropolitan University',
  ljmu: 'Liverpool John Moores University',
  ntu: 'Nottingham Trent University',
  uea: 'University of East Anglia',
  qub: 'Queen’s University Belfast',
  "queens university belfast": 'Queen’s University Belfast',
  soas: 'SOAS University of London',
  'royal holloway': 'Royal Holloway, University of London',
  goldsmiths: 'Goldsmiths, University of London',
  imperial: 'Imperial College London',
  'oxford university': 'University of Oxford',
  'cambridge university': 'University of Cambridge',
  'manchester university': 'University of Manchester',
  'leeds university': 'University of Leeds',
  'university of bolton': 'University of Greater Manchester',
  ugm: 'University of Greater Manchester',
  ual: 'University of the Arts London',
  'central saint martins': 'University of the Arts London',
  lsbu: 'London South Bank University',
  'south bank university': 'London South Bank University',
  uel: 'University of East London',
  uwl: 'University of West London',
  uws: 'University of the West of Scotland',
  usw: 'University of South Wales',
  uwtsd: 'University of Wales Trinity Saint David',
  'trinity saint david': 'University of Wales Trinity Saint David',
  'london met': 'London Metropolitan University',
  'london metropolitan': 'London Metropolitan University',
  middlesex: 'Middlesex University',
  mdx: 'Middlesex University',
  staffs: 'Staffordshire University',
  'staffs uni': 'Staffordshire University',
  bnu: 'Buckinghamshire New University',
  'bucks new': 'Buckinghamshire New University',
  'bucks new university': 'Buckinghamshire New University',
  ysj: 'York St John University',
  'york st john': 'York St John University',
  bgu: 'Bishop Grosseteste University',
  uhi: 'University of the Highlands and Islands',
  lshtm: 'London School of Hygiene & Tropical Medicine',
  'london school of hygiene and tropical medicine': 'London School of Hygiene & Tropical Medicine',
  rvc: 'Royal Veterinary College',
  rca: 'Royal College of Art',
  rcm: 'Royal College of Music',
  rncm: 'Royal Northern College of Music',
  rcs: 'Royal Conservatoire of Scotland',
  rwcmd: 'Royal Welsh College of Music & Drama',
  'royal welsh college of music and drama': 'Royal Welsh College of Music & Drama',
  lipa: 'Liverpool Institute for Performing Arts',
  gsa: 'Glasgow School of Art',
  qmu: 'Queen Margaret University',
  sruc: 'Scotland’s Rural College',
  lstm: 'Liverpool School of Tropical Medicine',
  ucb: 'University College Birmingham',
  lbs: 'London Business School',
  bpp: 'BPP University',
  ulaw: 'The University of Law',
  'law school': 'The University of Law',
  ou: 'The Open University',
  nua: 'Norwich University of the Arts',
  aub: 'Arts University Bournemouth',
  uca: 'University for the Creative Arts',
  aup: 'Arts University Plymouth',
  'plymouth college of art': 'Arts University Plymouth',
  "st mary's twickenham": 'St Mary’s University, Twickenham',
  'st marys twickenham': 'St Mary’s University, Twickenham',
  'st marys university twickenham': 'St Mary’s University, Twickenham',
  "regent's university": 'Regent’s University London',
  'regents university': 'Regent’s University London',
  'regents university london': 'Regent’s University London',
  'scotlands rural college': 'Scotland’s Rural College',
  'st marys university college belfast': 'St Mary’s University College Belfast',
  courtauld: 'Courtauld Institute of Art',
  birkbeck: 'Birkbeck, University of London',
  abertay: 'Abertay University',
  falmouth: 'Falmouth University',
  marjon: 'Plymouth Marjon University',
  'liverpool hope': 'Liverpool Hope University',
  'hope university': 'Liverpool Hope University',
  'leeds trinity': 'Leeds Trinity University',
  solent: 'Solent University',
  'southampton solent university': 'Solent University',
  'trinity laban': 'Trinity Laban Conservatoire of Music and Dance',
  guildhall: 'Guildhall School of Music and Drama',
  'royal central': 'Royal Central School of Speech and Drama',
  'central school of speech and drama': 'Royal Central School of Speech and Drama',
  northeastern: 'Northeastern University London',
  'new college of the humanities': 'Northeastern University London',
  'new model institute for technology and engineering': 'NMITE',
  'leeds college of music': 'Leeds Conservatoire',
};

const BY_NAME = new Map(Object.entries(CAMPUSES).map(([k, v]) => [norm(k), { name: k, ...v }]));

/** The campus for a university name from our list, or undefined if we'll need to look it up. */
export function knownCampus(university: string): Place | undefined {
  const n = norm(university);
  // "Chester uni", "Derby university" and "Derby" mean the University of Derby, and so on.
  const place = n.replace(/\s+(uni|university)$/, '');
  const find = (k: string) => BY_NAME.get(k) ?? BY_NAME.get(norm(ALIASES[k] ?? ''));
  const hit = find(n) ?? find(`university of ${place}`) ?? find(`${place} university`);
  return hit ? { name: hit.name, box: hit.box, pin: hit.pin } : undefined;
}

/** A box about `km` across centred on a point. */
export function boxAround([lat, lon]: [number, number], km = 0.6): Box {
  const dlat = km / 2 / 111;
  const dlon = km / 2 / (111 * Math.cos((lat * Math.PI) / 180));
  return [lat - dlat, lon - dlon, lat + dlat, lon + dlon];
}

/** The same centre, `f` times wider. */
export function grow([s, w, n, e]: Box, f: number): Box {
  const cy = (s + n) / 2;
  const cx = (w + e) / 2;
  return [cy - ((n - s) * f) / 2, cx - ((e - w) * f) / 2, cy + ((n - s) * f) / 2, cx + ((e - w) * f) / 2];
}

const isApple = () => Platform.OS === 'ios' || (Platform.OS === 'web' && typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent));

/** Walking directions in Apple Maps on Apple devices, Google Maps everywhere else. */
export function directionsUrl(p: Place) {
  const [lat, lon] = p.pin;
  return isApple()
    ? `https://maps.apple.com/?daddr=${lat},${lon}&dirflg=w&q=${encodeURIComponent(p.name)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`;
}

/** The place in the phone's own maps app. */
export function openInMapsUrl(p: Place) {
  const [lat, lon] = p.pin;
  return isApple()
    ? `https://maps.apple.com/?ll=${lat},${lon}&q=${encodeURIComponent(p.name)}&z=16`
    : `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
}

interface NominatimResult {
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  boundingbox: [string, string, string, string];
  category?: string;
  type?: string;
}

const SEARCH = 'https://nominatim.openstreetmap.org/search';

async function nominatim(params: Record<string, string>): Promise<NominatimResult[]> {
  const q = new URLSearchParams({ format: 'jsonv2', countrycodes: 'gb', 'accept-language': 'en-GB', ...params });
  const res = await fetch(`${SEARCH}?${q.toString()}`, { headers: Platform.OS === 'web' ? {} : { 'User-Agent': 'UniCircle/1.0' } });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  return res.json();
}

function toPlace(r: NominatimResult): Place {
  const name = r.name || r.display_name.split(', ')[0];
  // The address after the name, e.g. "Burlington Street, Chorlton-on-Medlock". Some names already hold
  // commas ("Main Library, University of Manchester"), so drop every part the name already says.
  const rest = r.display_name.startsWith(`${name}, `) ? r.display_name.slice(name.length + 2) : r.display_name;
  const inName = norm(name);
  const detail = rest
    .split(', ')
    .filter((x) => x !== name && !/^\d+$/.test(x) && !inName.includes(norm(x)))
    .slice(0, 2)
    .join(', ');
  const [s, n, w, e] = r.boundingbox.map(Number);
  const pin: [number, number] = [Number(r.lat), Number(r.lon)];
  const km = Math.max((n - s) * 111, (e - w) * 111 * Math.cos((pin[0] * Math.PI) / 180));
  return { name, detail, pin, box: km > 0.4 && km < 3 ? grow([s, w, n, e], 1.2) : boxAround(pin, 0.6) };
}

const CAMPUS_KINDS = new Set(['amenity/university', 'amenity/college', 'building/university', 'building/college', 'office/educational_institution']);
const COMMON_WORDS = new Set(['university', 'uni', 'of', 'the', 'college', 'and', 'school', 'institute', 'campus', 'for', 'at', 'in', 'london']);

/**
 * Find a university we don't have in our list. Only a university or college whose name has the
 * distinctive words the student typed counts: never a shop, a bus stop, or another university.
 * Null when there's no such place, so the student can find their campus themselves.
 */
export async function lookUpCampus(university: string): Promise<Place | null> {
  const res = await nominatim({ q: university, limit: '8' });
  const words = norm(university)
    .split(' ')
    .filter((w) => w.length > 1 && !COMMON_WORDS.has(w));
  const r = res.find((x) => {
    if (!CAMPUS_KINDS.has(`${x.category}/${x.type}`)) return false;
    const name = norm(x.name || x.display_name);
    return words.every((w) => name.includes(w));
  });
  if (!r) return null;
  const p = toPlace(r);
  // Frame the university's whole outline when it's campus-sized; otherwise a campus-sized box on the pin.
  const [s, n, w, e] = r.boundingbox.map(Number);
  const km = Math.max((n - s) * 111, (e - w) * 111 * Math.cos((p.pin[0] * Math.PI) / 180));
  const box = km >= 0.8 && km <= 2.6 ? grow([s, w, n, e], 1.1) : boxAround(p.pin, km > 2.6 ? 1.8 : 1.1);
  return { ...p, name: university, box };
}

/** Buildings and places on or near campus, e.g. "library" or "Students' Union". */
export async function searchCampus(query: string, campus: Place): Promise<Place[]> {
  const near = grow(campus.box, 2.5);
  const viewbox = `${near[1]},${near[2]},${near[3]},${near[0]}`;
  let res = await nominatim({ q: query, viewbox, bounded: '1', limit: '6' });
  if (!res.length) res = await nominatim({ q: `${query}, ${campus.name}`, limit: '6' });
  const seen = new Set<string>();
  const [s, w, n, e] = campus.box;
  const onCampus = (p: Place) => p.pin[0] >= s && p.pin[0] <= n && p.pin[1] >= w && p.pin[1] <= e;
  const away = (p: Place) => Math.hypot(p.pin[0] - campus.pin[0], (p.pin[1] - campus.pin[1]) * Math.cos((campus.pin[0] * Math.PI) / 180));
  return res
    .map(toPlace)
    .filter((p) => {
      const k = `${p.name}|${p.pin[0].toFixed(4)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    // The campus's own buildings first, nearest first; then anything just off campus.
    .sort((a, z) => Number(onCampus(z)) - Number(onCampus(a)) || away(a) - away(z))
    .slice(0, 5);
}

/** Search anywhere in the UK, for when we couldn't place the student's campus. */
export async function searchPlaces(query: string): Promise<Place[]> {
  return (await nominatim({ q: query, limit: '6' })).map(toPlace).slice(0, 5);
}

/** A place worth framing as a whole campus: at least about a kilometre across. */
export function asCampus(p: Place): Place {
  const [s, w, n, e] = p.box;
  const km = Math.max((n - s) * 111, (e - w) * 111 * Math.cos((p.pin[0] * Math.PI) / 180));
  return km >= 0.9 ? p : { ...p, box: boxAround(p.pin, 1.1) };
}
