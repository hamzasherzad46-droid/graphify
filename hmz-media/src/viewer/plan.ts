/** The example studio, in metres. x runs along the 5.6 m side, y down the page. Drawn as the plan and used for walking. */
export type Rect = [x: number, y: number, w: number, d: number];
export const ROOM = { w: 5.6, d: 3.6, wall: 0.2 };
/** Solid walls, exactly as they are cut in the model. */
export const WALLS: Rect[] = [
  [-0.2, -0.2, 6, 0.2], [-0.2, 3.6, 6, 0.2],
  [5.6, 0, 0.2, 0.75], [5.6, 2.85, 0.2, 0.75],
  [-0.2, 0, 0.2, 1.78], [-0.2, 2.62, 0.2, 0.98],
  [0, 1.5, 1.05, 0.1], [1.77, 1.5, 0.33, 0.1], [2, 0, 0.1, 1.5],
];
export const WINDOW: Rect = [5.6, 0.75, 0.2, 2.1];
/** Furniture that blocks the way. Also drawn on the plan. */
export const OBSTACLES: Rect[] = [
  [3.5, 0.03, 2.03, 1.21], [2.13, 0.02, 0.9, 0.6], [5.1, 1.29, 0.4, 0.38], [3.62, 2.98, 1.4, 0.6],
  [0.35, 3, 2, 0.6], [0.01, 0.01, 0.79, 1.48], [1.03, 0.01, 0.36, 0.66], [1.5, 0.01, 0.49, 0.38],
  [5.09, 3.09, 0.38, 0.38], [4.02, 2.38, 0.5, 0.52], [2.39, 3.29, 0.26, 0.26], [3.12, 0.03, 0.3, 0.38],
];
/** Where a visitor can stand. Each has its own 360 degree render, so these must match room/pano.py. */
export const SPOTS: Record<string, [number, number]> = { enter: [1.75, 2.42], middle: [3.25, 1.98], window: [5.0, 2.12], door: [0.62, 2.3], shower: [1.36, 1.02] };
export const AREA = 20.2;
const R = 0.2, CELL = 0.08;
const NX = Math.floor(ROOM.w / CELL), NY = Math.floor(ROOM.d / CELL);
const hit = (r: Rect, x: number, y: number, m: number) => x > r[0] - m && x < r[0] + r[2] + m && y > r[1] - m && y < r[1] + r[3] + m;
export const canStand = (x: number, y: number) =>
  x > 0.25 && y > 0.25 && x < ROOM.w - 0.25 && y < ROOM.d - 0.25 && ![...WALLS, ...OBSTACLES].some((r) => hit(r, x, y, R));

/** Shortest walk between two spots, or to the nearest place a person could stand. */
export function route(from: [number, number], to: [number, number]): [number, number][] {
  const id = (i: number, j: number) => j * NX + i;
  const at = (i: number, j: number): [number, number] => [(i + 0.5) * CELL, (j + 0.5) * CELL];
  const cell = (p: [number, number]) => [Math.min(NX - 1, Math.max(0, Math.floor(p[0] / CELL))), Math.min(NY - 1, Math.max(0, Math.floor(p[1] / CELL)))] as const;
  const [si, sj] = cell(from);
  const prev = new Int32Array(NX * NY).fill(-1), dist = new Float32Array(NX * NY).fill(Infinity);
  dist[id(si, sj)] = 0;
  const open = [id(si, sj)];
  let best = id(si, sj), bestD = Infinity;
  while (open.length) {
    let k = 0;
    for (let n = 1; n < open.length; n++) if (dist[open[n]] < dist[open[k]]) k = n;
    const c = open.splice(k, 1)[0], i = c % NX, j = (c / NX) | 0, p = at(i, j);
    const d = Math.hypot(p[0] - to[0], p[1] - to[1]) + dist[c] * 0.001;
    if (d < bestD) { bestD = d; best = c; }
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const u = i + a, v = j + b;
      if ((!a && !b) || u < 0 || v < 0 || u >= NX || v >= NY) continue;
      const q = at(u, v), nd = dist[c] + Math.hypot(a, b);
      if (!canStand(q[0], q[1]) || nd >= dist[id(u, v)]) continue;
      if (dist[id(u, v)] === Infinity) open.push(id(u, v));
      dist[id(u, v)] = nd; prev[id(u, v)] = c;
    }
  }
  const path: [number, number][] = [];
  for (let c = best; c !== -1; c = prev[c]) path.unshift(at(c % NX, (c / NX) | 0));
  path[0] = from;
  // straighten: skip corners that have a clear line past them
  const out = [path[0]];
  for (let i = 0; i < path.length - 1; ) {
    let j = path.length - 1;
    for (; j > i + 1; j--) {
      const [a, b] = [path[i], path[j]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05);
      let ok = true;
      for (let t = 1; t <= n && ok; t++) ok = canStand(a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n) || t < 3;
      if (ok) break;
    }
    out.push(path[j]); i = j;
  }
  return out;
}
