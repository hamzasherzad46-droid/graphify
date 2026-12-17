/**
 * Walking directions, worked out on the phone from the same street data the campus map is drawn from.
 * Footpaths, steps and streets are joined into one network, the shortest walk through it is found
 * with A*, and the walk is turned into a few plain steps ("Turn left onto Oxford Road").
 */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { STREET_DATA } from './street-data';

export type LatLon = [number, number];
export type Turn = 'start' | 'straight' | 'slight-left' | 'slight-right' | 'left' | 'right' | 'sharp-left' | 'sharp-right' | 'arrive';
export interface Step {
  text: string;
  metres: number;
  turn: Turn;
}
export interface Walk {
  /** The route as [lon, lat] points, for drawing on the map. */
  line: [number, number][];
  metres: number;
  seconds: number;
  steps: Step[];
}

/** Too far to walk: the student is better off with a bus, train or their maps app. */
export class TooFarError extends Error {
  metres: number;
  constructor(metres: number) {
    super('Too far to walk');
    this.metres = metres;
  }
}


const Z = 14; // the most detailed tiles, which include every footpath
const EXTENT = 4096;
const WORLD = 2 ** Z * EXTENT;
const SPEED = 1.35; // metres a second: an easy walking pace, about 4.9 km/h
const MAX_WALK = 4500; // metres in a straight line

// ---- Coordinates: "global pixels" on the z14 tile grid, shared exactly by every tile ----

const toX = (lon: number) => ((lon + 180) / 360) * WORLD;
const toY = (lat: number) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * WORLD;
};
const toLon = (x: number) => (x / WORLD) * 360 - 180;
const toLat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / WORLD))) * 180) / Math.PI;
/** Metres per global pixel at a latitude. */
const mpp = (lat: number) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / WORLD;

/** Straight-line distance in metres. */
export function metresBetween(a: LatLon, b: LatLon) {
  const k = Math.PI / 180;
  const x = (b[1] - a[1]) * k * Math.cos(((a[0] + b[0]) / 2) * k);
  const y = (b[0] - a[0]) * k;
  return Math.hypot(x, y) * 6371000;
}

// ---- Street data tiles ----

/** How easy each kind of way is to walk: 1 is a footpath. Anything missing can't be walked. */
const COST: Record<string, number> = {
  path: 1,
  pedestrian: 1,
  track: 1.1,
  minor: 1.05,
  service: 1.1,
  tertiary: 1.12,
  secondary: 1.15,
  primary: 1.15,
  trunk: 1.4,
  pier: 1,
};
type Kind = 0 | 1 | 2; // road, path, steps

interface Way {
  pts: number[]; // x0, y0, x1, y1, ...
  cost: number;
  kind: Kind;
  deck: boolean; // a bridge or tunnel: it doesn't meet what it passes over or under
}
interface Named {
  pts: number[];
  name: string;
}
/** A place drawn on the map: a café, a shop, a bus stop. */
interface Poi {
  x: number;
  y: number;
  name: string;
  cls: string;
  sub: string;
}
interface TileData {
  ways: Way[];
  names: Named[];
  pois: Poi[];
}
/** The kinds of place kept from the street data, for "what's nearby". */
const POI_KINDS = new Set(['cafe', 'fast_food', 'restaurant', 'bakery', 'grocery', 'shop', 'atm', 'bank', 'library', 'pharmacy', 'bus', 'sports_centre', 'post']);

let template: Promise<string> | undefined;
function tileTemplate() {
  template ??= fetch(STREET_DATA)
    .then((r) => r.json())
    .then((j: { tiles: string[] }) => j.tiles[0])
    .catch((e) => {
      template = undefined;
      throw e;
    });
  return template;
}

const tiles = new Map<string, Promise<TileData>>();

function loadTile(tx: number, ty: number): Promise<TileData> {
  const key = `${tx}/${ty}`;
  let p = tiles.get(key);
  if (!p) {
    p = tileTemplate()
      .then((t) => fetch(t.replace('{z}', String(Z)).replace('{x}', String(tx)).replace('{y}', String(ty))))
      .then((r) => {
        if (!r.ok) throw new Error(`Street data ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => readTile(new Uint8Array(buf), tx, ty));
    p.catch(() => tiles.delete(key));
    tiles.set(key, p);
  }
  return p;
}

function readTile(buf: Uint8Array, tx: number, ty: number): TileData {
  const vt = new VectorTile(new PbfReader(buf));
  const ways: Way[] = [];
  const names: Named[] = [];
  const t = vt.layers.transportation;
  if (t) {
    const s = EXTENT / t.extent;
    for (let i = 0; i < t.length; i++) {
      const f = t.feature(i);
      const p = f.properties;
      const cls = String(p.class ?? '');
      const sub = String(p.subclass ?? '');
      let cost = COST[cls];
      if (cost === undefined || p.foot === 'no') continue;
      if (p.access === 'no' && p.foot !== 'yes') cost *= 4;
      const kind: Kind = sub === 'steps' ? 2 : cls === 'path' || cls === 'pedestrian' || cls === 'pier' ? 1 : 0;
      if (kind === 2) cost *= 1.3;
      const deck = p.brunnel === 'bridge' || p.brunnel === 'tunnel';
      for (const ring of f.loadGeometry()) {
        const pts: number[] = [];
        for (const pt of ring) pts.push(tx * EXTENT + Math.round(pt.x * s), ty * EXTENT + Math.round(pt.y * s));
        // Squares and plazas come as outlines: walk around their edge.
        if (f.type === 3 && pts.length >= 4) pts.push(pts[0], pts[1]);
        if (pts.length >= 4) ways.push({ pts, cost, kind, deck });
      }
    }
  }
  const n = vt.layers.transportation_name;
  if (n) {
    const s = EXTENT / n.extent;
    for (let i = 0; i < n.length; i++) {
      const f = n.feature(i);
      const name = f.properties['name:en'] || f.properties.name;
      if (!name || f.properties.class === 'motorway') continue;
      for (const ring of f.loadGeometry()) {
        const pts: number[] = [];
        for (const pt of ring) pts.push(tx * EXTENT + Math.round(pt.x * s), ty * EXTENT + Math.round(pt.y * s));
        if (pts.length >= 4) names.push({ pts, name: String(name) });
      }
    }
  }
  const pois: Poi[] = [];
  const q = vt.layers.poi;
  if (q) {
    const s = EXTENT / q.extent;
    for (let i = 0; i < q.length; i++) {
      const f = q.feature(i);
      const cls = String(f.properties.class ?? '');
      if (!POI_KINDS.has(cls)) continue;
      const pt = f.loadGeometry()[0]?.[0];
      // Places just over the tile's edge are repeated in the next tile: count each once.
      if (!pt || pt.x < 0 || pt.y < 0 || pt.x >= q.extent || pt.y >= q.extent) continue;
      const name = f.properties['name:en'] || f.properties.name || '';
      pois.push({ x: tx * EXTENT + pt.x * s, y: ty * EXTENT + pt.y * s, name: String(name), cls, sub: String(f.properties.subclass ?? '') });
    }
  }
  return { ways, names, pois };
}

// ---- A grid of line segments, for "what's the nearest path to here?" ----

const CELL = 48; // global pixels, about 17 m

class SegmentGrid {
  private cells = new Map<number, number[]>();
  // Each segment: ax, ay, bx, by, and a value (an edge or a name).
  readonly segs: number[] = [];
  add(ax: number, ay: number, bx: number, by: number, value: number) {
    const id = this.segs.length / 5;
    this.segs.push(ax, ay, bx, by, value);
    const x0 = Math.floor(Math.min(ax, bx) / CELL);
    const x1 = Math.floor(Math.max(ax, bx) / CELL);
    const y0 = Math.floor(Math.min(ay, by) / CELL);
    const y1 = Math.floor(Math.max(ay, by) / CELL);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const k = cx * 1e7 + cy;
        const list = this.cells.get(k);
        if (list) list.push(id);
        else this.cells.set(k, [id]);
      }
  }
  /** The nearest segment to (x, y) within `r` pixels that passes `ok`, with the closest point on it. */
  nearest(x: number, y: number, r: number, ok: (id: number) => boolean) {
    let best = -1;
    let bestD = r;
    let px = 0;
    let py = 0;
    let t = 0;
    const seen = new Set<number>();
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
      for (let cy = Math.floor((y - r) / CELL); cy <= Math.floor((y + r) / CELL); cy++) {
        const list = this.cells.get(cx * 1e7 + cy);
        if (!list) continue;
        for (const id of list) {
          if (seen.has(id)) continue;
          seen.add(id);
          if (!ok(id)) continue;
          const s = this.segs;
          const ax = s[id * 5], ay = s[id * 5 + 1], bx = s[id * 5 + 2], by = s[id * 5 + 3];
          const dx = bx - ax, dy = by - ay;
          const len2 = dx * dx + dy * dy;
          const u = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
          const qx = ax + u * dx, qy = ay + u * dy;
          const d = Math.hypot(x - qx, y - qy);
          if (d < bestD) {
            bestD = d;
            best = id;
            px = qx;
            py = qy;
            t = u;
          }
        }
      }
    return best < 0 ? null : { id: best, x: px, y: py, t, d: bestD };
  }
}

// ---- The walking network ----

/**
 * Where two ways cross on the ground, people can turn from one onto the other. The street data
 * sometimes drops the shared point (a straight road loses its middle points), so find every
 * crossing and give both ways a point there. Bridges and tunnels are left out.
 * Returns, per segment, the crossings along it: position (0 to 1), x, y, repeated.
 */
function crossings(raw: number[], ways: Way[]) {
  const cells = new Map<number, number[]>();
  for (let id = 0; id < raw.length / 5; id++) {
    if (ways[raw[id * 5 + 4]].deck) continue;
    const ax = raw[id * 5], ay = raw[id * 5 + 1], bx = raw[id * 5 + 2], by = raw[id * 5 + 3];
    for (let cx = Math.floor(Math.min(ax, bx) / CELL); cx <= Math.floor(Math.max(ax, bx) / CELL); cx++)
      for (let cy = Math.floor(Math.min(ay, by) / CELL); cy <= Math.floor(Math.max(ay, by) / CELL); cy++) {
        const k = cx * 1e7 + cy;
        const list = cells.get(k);
        if (list) list.push(id);
        else cells.set(k, [id]);
      }
  }
  const cuts = new Map<number, number[]>();
  const cut = (id: number, t: number, x: number, y: number) => {
    const list = cuts.get(id);
    if (list) list.push(t, x, y);
    else cuts.set(id, [t, x, y]);
  };
  const EPS = 1e-6;
  for (const [k, list] of cells) {
    const cx = Math.floor(k / 1e7);
    const cy = k - cx * 1e7;
    for (let m = 0; m < list.length; m++)
      for (let n = m + 1; n < list.length; n++) {
        const i = list[m] * 5, j = list[n] * 5;
        const px = raw[i], py = raw[i + 1], rx = raw[i + 2] - px, ry = raw[i + 3] - py;
        const qx = raw[j], qy = raw[j + 1], sx = raw[j + 2] - qx, sy = raw[j + 3] - qy;
        const den = rx * sy - ry * sx;
        if (Math.abs(den) < EPS) continue; // parallel
        const t = ((qx - px) * sy - (qy - py) * sx) / den;
        const u = ((qx - px) * ry - (qy - py) * rx) / den;
        if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) continue;
        const ix = px + t * rx, iy = py + t * ry;
        if (Math.floor(ix / CELL) !== cx || Math.floor(iy / CELL) !== cy) continue; // counted in its own cell
        const X = Math.round(ix), Y = Math.round(iy);
        if (t > EPS && t < 1 - EPS) cut(list[m], t, X, Y);
        if (u > EPS && u < 1 - EPS) cut(list[n], u, X, Y);
      }
  }
  return cuts;
}

interface Graph {
  xs: number[];
  ys: number[];
  adj: number[][]; // per node: neighbour, cost, kind, ... repeated
  edges: SegmentGrid; // value = index into edgeList
  edgeList: number[]; // a, b, cost multiplier ×100, kind
  comp: Int32Array;
  big: number; // the largest connected piece of the network
}

function buildGraph(data: TileData[], scale: number): Graph {
  const index = new Map<number, number>();
  const xs: number[] = [];
  const ys: number[] = [];
  const adj: number[][] = [];
  const node = (x: number, y: number) => {
    const k = x * 67108864 + y;
    let i = index.get(k);
    if (i === undefined) {
      i = xs.length;
      index.set(k, i);
      xs.push(x);
      ys.push(y);
      adj.push([]);
    }
    return i;
  };
  const seen = new Set<string>();
  const edges = new SegmentGrid();
  const edgeList: number[] = [];
  const link = (a: number, b: number, mult: number, kind: Kind, extra = 0) => {
    const len = (Math.hypot(xs[a] - xs[b], ys[a] - ys[b]) + extra) * scale;
    adj[a].push(b, len * mult, kind);
    adj[b].push(a, len * mult, kind);
  };
  const ways = data.flatMap((t) => t.ways);
  const raw: number[] = []; // ax, ay, bx, by, way
  ways.forEach((w, wi) => {
    for (let i = 0; i + 3 < w.pts.length; i += 2) raw.push(w.pts[i], w.pts[i + 1], w.pts[i + 2], w.pts[i + 3], wi);
  });
  const cuts = crossings(raw, ways);
  for (let id = 0; id < raw.length / 5; id++) {
    const w = ways[raw[id * 5 + 4]];
    // The segment, broken wherever another way crosses it.
    const pts = [raw[id * 5], raw[id * 5 + 1]];
    const c = cuts.get(id);
    if (c) {
      const order = c.map((_, k) => k).filter((k) => k % 3 === 0).sort((p, q) => c[p] - c[q]);
      for (const k of order) pts.push(c[k + 1], c[k + 2]);
    }
    pts.push(raw[id * 5 + 2], raw[id * 5 + 3]);
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const a = node(pts[i], pts[i + 1]);
      const b = node(pts[i + 2], pts[i + 3]);
      if (a === b) continue;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(key)) continue; // the same street, seen again in a neighbouring tile
      seen.add(key);
      link(a, b, w.cost, w.kind);
      edges.add(xs[a], ys[a], xs[b], ys[b], edgeList.length / 4);
      edgeList.push(a, b, Math.round(w.cost * 100), w.kind);
    }
  }

  // Paths that stop just short of another (a gap in the data, or the edge of a tile): join them up.
  const SNAP = 4 / scale; // 4 metres
  const ends: number[] = [];
  for (let i = 0; i < adj.length; i++) if (adj[i].length === 3) ends.push(i);
  for (const i of ends) {
    const own = adj[i][0];
    const hit = edges.nearest(xs[i], ys[i], SNAP, (id) => {
      const e = edges.segs[id * 5 + 4] * 4;
      return edgeList[e] !== i && edgeList[e + 1] !== i && edgeList[e] !== own && edgeList[e + 1] !== own;
    });
    if (!hit) continue;
    const e = edges.segs[hit.id * 5 + 4] * 4;
    const [a, b, m, kind] = [edgeList[e], edgeList[e + 1], edgeList[e + 2] / 100, edgeList[e + 3] as Kind];
    link(i, a, m, kind, hit.d + Math.hypot(hit.x - xs[a], hit.y - ys[a]) - Math.hypot(xs[i] - xs[a], ys[i] - ys[a]));
    link(i, b, m, kind, hit.d + Math.hypot(hit.x - xs[b], hit.y - ys[b]) - Math.hypot(xs[i] - xs[b], ys[i] - ys[b]));
  }

  // Connected pieces, so a start point is never put on an isolated corridor.
  const comp = new Int32Array(xs.length).fill(-1);
  const sizes: number[] = [];
  for (let s = 0; s < xs.length; s++) {
    if (comp[s] >= 0) continue;
    const c = sizes.length;
    let size = 0;
    const stack = [s];
    comp[s] = c;
    while (stack.length) {
      const v = stack.pop()!;
      size++;
      const a = adj[v];
      for (let k = 0; k < a.length; k += 3)
        if (comp[a[k]] < 0) {
          comp[a[k]] = c;
          stack.push(a[k]);
        }
    }
    sizes.push(size);
  }
  const big = sizes.indexOf(Math.max(...sizes));
  return { xs, ys, adj, edges, edgeList, comp, big };
}

/** A binary heap of [priority, node]. */
class Heap {
  private p: number[] = [];
  private v: number[] = [];
  get size() {
    return this.v.length;
  }
  push(pri: number, val: number) {
    const p = this.p, v = this.v;
    let i = v.length;
    p.push(pri);
    v.push(val);
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (p[j] <= pri) break;
      p[i] = p[j];
      v[i] = v[j];
      i = j;
    }
    p[i] = pri;
    v[i] = val;
  }
  pop() {
    const p = this.p, v = this.v;
    const top = v[0];
    const lp = p.pop()!;
    const lv = v.pop()!;
    if (v.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= v.length) break;
        if (c + 1 < v.length && p[c + 1] < p[c]) c++;
        if (p[c] >= lp) break;
        p[i] = p[c];
        v[i] = v[c];
        i = c;
      }
      p[i] = lp;
      v[i] = lv;
    }
    return top;
  }
}

// ---- Turning a line into steps ----

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

interface Leg {
  pts: number[]; // x, y pairs
  name: string;
  kind: Kind;
  metres: number;
  /** Where the leg was heading before a few metres were folded onto its end, if they were. */
  heading?: number[];
}

function bearing(ax: number, ay: number, bx: number, by: number) {
  return (Math.atan2(bx - ax, ay - by) * 180) / Math.PI; // 0 = north, clockwise; y grows southwards
}
/** Bearing over the first (or last) `px` pixels of a leg, so a tiny wiggle doesn't count as a turn. */
function legBearing(l: Leg, atEnd: boolean, px: number) {
  const p = atEnd && l.heading ? l.heading : l.pts;
  const n = p.length / 2;
  if (!atEnd) {
    let i = 1;
    while (i < n - 1 && Math.hypot(p[i * 2] - p[0], p[i * 2 + 1] - p[1]) < px) i++;
    return bearing(p[0], p[1], p[i * 2], p[i * 2 + 1]);
  }
  let i = n - 2;
  const ex = p[(n - 1) * 2], ey = p[(n - 1) * 2 + 1];
  while (i > 0 && Math.hypot(ex - p[i * 2], ey - p[i * 2 + 1]) < px) i--;
  return bearing(p[i * 2], p[i * 2 + 1], ex, ey);
}
const delta = (a: number, b: number) => ((b - a + 540) % 360) - 180;

function turnOf(d: number): Turn {
  const a = Math.abs(d);
  if (a < 28) return 'straight';
  const side = d > 0 ? 'right' : 'left';
  if (a < 60) return `slight-${side}` as Turn;
  if (a < 140) return side;
  return `sharp-${side}` as Turn;
}

function where(l: Leg, first: boolean) {
  if (l.name) return `${first ? 'on' : 'onto'} ${l.name}`;
  if (l.kind === 2) return first ? 'up or down the steps' : 'and take the steps';
  if (l.kind === 1) return first ? 'along the path' : 'onto the path';
  return '';
}

function describe(legs: Leg[], scale: number, destination: string): Step[] {
  const steps: Step[] = [];
  const px = 12 / scale;
  legs.forEach((l, i) => {
    const metres = Math.max(5, Math.round(l.metres / 5) * 5);
    if (i === 0) {
      const b = (legBearing(l, false, px) + 360) % 360;
      const dir = COMPASS[Math.round(b / 45) % 8];
      steps.push({ text: `Head ${dir} ${where(l, true)}`.trim(), metres, turn: 'start' });
      return;
    }
    const turn = turnOf(delta(legBearing(legs[i - 1], true, px), legBearing(l, false, px)));
    const verb = {
      straight: 'Continue',
      'slight-left': 'Bear left',
      'slight-right': 'Bear right',
      left: 'Turn left',
      right: 'Turn right',
      'sharp-left': 'Turn sharp left',
      'sharp-right': 'Turn sharp right',
    }[turn as Exclude<Turn, 'start' | 'arrive'>];
    steps.push({ text: `${verb} ${where(l, false)}`.trim(), metres, turn });
  });
  steps.push({ text: `Arrive at ${destination}`, metres: 0, turn: 'arrive' });
  return steps;
}

/** Join the edges of a route into legs: one per street or path, split where the walk turns a corner. */
function toLegs(g: Graph, path: number[], kinds: number[], nameOf: (a: number, b: number, kind: number) => string, scale: number): Leg[] {
  let legs: Leg[] = [];
  const px = 12 / scale;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    const kind = kinds[i] as Kind;
    const name = nameOf(a, b, kind);
    const len = Math.hypot(g.xs[b] - g.xs[a], g.ys[b] - g.ys[a]) * scale;
    const last = legs[legs.length - 1];
    const sameWay = last && last.name === name && (name !== '' || last.kind === kind);
    const junction = (g.adj[a]?.length ?? 0) >= 9; // three or more ways meet here
    let corner = false;
    if (last && junction && last.metres > 8) {
      const into = bearing(g.xs[a], g.ys[a], g.xs[b], g.ys[b]);
      corner = Math.abs(delta(legBearing(last, true, px), into)) > 50;
    }
    if (last && sameWay && !corner) {
      last.pts.push(g.xs[b], g.ys[b]);
      last.metres += len;
    } else legs.push({ pts: [g.xs[a], g.ys[a], g.xs[b], g.ys[b]], name, kind, metres: len });
  }
  // Fold in tiny legs (a few metres across a junction or a road crossing), unnamed paths that
  // carry straight on, and more of the same street, so the steps stay few and clear.
  const merged: Leg[] = [];
  for (const l of legs) {
    const prev = merged[merged.length - 1];
    const turn = prev ? turnOf(delta(legBearing(prev, true, px), legBearing(l, false, px))) : 'straight';
    const carriesOn = (turn === 'straight' && l.name === '') || (l.name !== '' && l.name === prev?.name);
    if (prev && (l.metres < 18 || carriesOn)) {
      // A few metres sideways (over to the other pavement, round a bollard) don't change where the walk is heading.
      if (carriesOn) prev.heading = undefined;
      else prev.heading ??= prev.pts.slice();
      prev.pts.push(...l.pts.slice(2));
      prev.metres += l.metres;
    } else merged.push({ ...l, pts: l.pts.slice() });
  }
  legs = merged;
  // A short first leg (getting onto the path) is folded forward instead.
  if (legs.length > 1 && legs[0].metres < 12) {
    const [a, b] = legs;
    legs.splice(0, 2, { ...b, pts: [...a.pts, ...b.pts.slice(2)], metres: a.metres + b.metres });
  }
  return legs;
}

/**
 * The walk from `from` to `to`, with steps. Throws TooFarError beyond walking distance, and an
 * ordinary Error if the street data can't be loaded or no path joins the two points.
 */
export async function walkingRoute(from: LatLon, to: LatLon, destination: string): Promise<Walk> {
  const straight = metresBetween(from, to);
  if (straight > MAX_WALK) throw new TooFarError(straight);

  const fx = toX(from[1]), fy = toY(from[0]);
  const tx = toX(to[1]), ty = toY(to[0]);
  const scale = mpp((from[0] + to[0]) / 2);
  const pad = Math.max(300, straight * 0.3) / scale;
  const x0 = Math.floor((Math.min(fx, tx) - pad) / EXTENT), x1 = Math.floor((Math.max(fx, tx) + pad) / EXTENT);
  const y0 = Math.floor((Math.min(fy, ty) - pad) / EXTENT), y1 = Math.floor((Math.max(fy, ty) + pad) / EXTENT);
  const jobs: Promise<TileData>[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push(loadTile(x, y));
  const data = await Promise.all(jobs);

  const g = buildGraph(data, scale);
  const reach = 250 / scale;
  const onNetwork = (id: number) => {
    const e = g.edges.segs[id * 5 + 4] * 4;
    return g.comp[g.edgeList[e]] === g.big;
  };
  const s = g.edges.nearest(fx, fy, reach, onNetwork);
  const t = g.edges.nearest(tx, ty, reach, onNetwork);
  if (!s || !t) throw new Error('No footpath nearby');

  // Two extra nodes where the start and end meet the network.
  const S = g.xs.length, T = S + 1;
  g.xs.push(s.x, t.x);
  g.ys.push(s.y, t.y);
  g.adj.push([], []);
  const join = (v: number, hit: NonNullable<typeof s>) => {
    const e = g.edges.segs[hit.id * 5 + 4] * 4;
    const [a, b, m, kind] = [g.edgeList[e], g.edgeList[e + 1], g.edgeList[e + 2] / 100, g.edgeList[e + 3]];
    for (const n of [a, b]) {
      const c = Math.hypot(g.xs[n] - hit.x, g.ys[n] - hit.y) * scale * m;
      g.adj[v].push(n, c, kind);
      g.adj[n].push(v, c, kind);
    }
    return e;
  };
  const es = join(S, s);
  const et = join(T, t);
  if (es === et) {
    // Start and end on the same stretch of path.
    const e = es;
    const c = Math.hypot(s.x - t.x, s.y - t.y) * scale * (g.edgeList[e + 2] / 100);
    g.adj[S].push(T, c, g.edgeList[e + 3]);
    g.adj[T].push(S, c, g.edgeList[e + 3]);
  }

  // A* search.
  const N = g.xs.length;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const prevKind = new Int8Array(N);
  const done = new Uint8Array(N);
  const h = (v: number) => Math.hypot(g.xs[v] - t.x, g.ys[v] - t.y) * scale;
  const heap = new Heap();
  dist[S] = 0;
  heap.push(h(S), S);
  while (heap.size) {
    const v = heap.pop();
    if (done[v]) continue;
    done[v] = 1;
    if (v === T) break;
    const a = g.adj[v];
    for (let k = 0; k < a.length; k += 3) {
      const n = a[k];
      const d = dist[v] + a[k + 1];
      if (d < dist[n]) {
        dist[n] = d;
        prev[n] = v;
        prevKind[n] = a[k + 2];
        heap.push(d + h(n), n);
      }
    }
  }
  if (!done[T]) throw new Error('No walking route found');

  const path: number[] = [];
  const kinds: number[] = [];
  for (let v = T; v !== -1; v = prev[v]) {
    path.push(v);
    if (prev[v] !== -1) kinds.push(prevKind[v]);
  }
  path.reverse();
  kinds.reverse();

  // Street names along the way.
  const names = new SegmentGrid();
  const nameList: string[] = [];
  for (const d of data)
    for (const n of d.names) {
      const i = nameList.push(n.name) - 1;
      for (let k = 0; k + 3 < n.pts.length; k += 2) names.add(n.pts[k], n.pts[k + 1], n.pts[k + 2], n.pts[k + 3], i);
    }
  const nameOf = (a: number, b: number, kind: number) => {
    const mx = (g.xs[a] + g.xs[b]) / 2, my = (g.ys[a] + g.ys[b]) / 2;
    const along = bearing(g.xs[a], g.ys[a], g.xs[b], g.ys[b]);
    const parallel = (tol: number) => (id: number) => {
      const q = names.segs;
      const d = Math.abs(delta(along, bearing(q[id * 5], q[id * 5 + 1], q[id * 5 + 2], q[id * 5 + 3])));
      return d < tol || d > 180 - tol;
    };
    // The street this is part of. A crossing over a street doesn't take its name.
    const hit = names.nearest(mx, my, 2 / scale, parallel(40));
    if (hit) return nameList[names.segs[hit.id * 5 + 4]];
    if (kind !== 1 || Math.hypot(g.xs[b] - g.xs[a], g.ys[b] - g.ys[a]) * scale < 3) return '';
    // A pavement drawn beside a street takes the street's name ("along Oxford Road").
    const side = names.nearest(mx, my, 15 / scale, parallel(20));
    return side ? nameList[names.segs[side.id * 5 + 4]] : '';
  };

  let metres = 0;
  for (let i = 0; i + 1 < path.length; i++) metres += Math.hypot(g.xs[path[i + 1]] - g.xs[path[i]], g.ys[path[i + 1]] - g.ys[path[i]]) * scale;
  metres += s.d * scale + t.d * scale;

  const legs = toLegs(g, path, kinds, nameOf, scale);
  const line: [number, number][] = [[from[1], from[0]]];
  for (const v of path) line.push([toLon(g.xs[v]), toLat(g.ys[v])]);
  line.push([to[1], to[0]]);
  return { line, metres, seconds: metres / SPEED, steps: describe(legs, scale, destination) };
}

export interface MapPlace {
  name: string;
  /** Its kind in the street data, e.g. "cafe", "grocery", "bus". */
  cls: string;
  /** More exactly, e.g. "convenience", "bus_stop". */
  sub: string;
  pin: LatLon;
  /** Straight-line distance from the point asked about. */
  metres: number;
}

/** Cafés, shops, cash machines and the like within `metres` of a point, nearest first. */
export async function placesAround(at: LatLon, metres: number): Promise<MapPlace[]> {
  const x = toX(at[1]), y = toY(at[0]);
  const scale = mpp(at[0]);
  const r = metres / scale;
  const jobs: Promise<TileData>[] = [];
  for (let tx = Math.floor((x - r) / EXTENT); tx <= Math.floor((x + r) / EXTENT); tx++)
    for (let ty = Math.floor((y - r) / EXTENT); ty <= Math.floor((y + r) / EXTENT); ty++) jobs.push(loadTile(tx, ty));
  const out: MapPlace[] = [];
  for (const t of await Promise.all(jobs))
    for (const p of t.pois) {
      const d = Math.hypot(p.x - x, p.y - y) * scale;
      if (d <= metres) out.push({ name: p.name, cls: p.cls, sub: p.sub, pin: [toLat(p.y), toLon(p.x)], metres: d });
    }
  return out.sort((a, b) => a.metres - b.metres);
}

/** "6 min" / "1 hr 5 min". */
export function walkTime(seconds: number) {
  const m = Math.max(1, Math.round(seconds / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
}

/** "350 m" / "1.2 km". */
export function walkDistance(metres: number) {
  if (metres < 1000) return `${Math.max(10, Math.round(metres / 10) * 10)} m`;
  return `${(metres / 1000).toFixed(metres < 10000 ? 1 : 0)} km`;
}
