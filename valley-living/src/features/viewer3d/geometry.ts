import type { FloorPlan, PlanRoom } from "@/features/marketplace/types";

// ── Plan analysis ───────────────────────────────────────────────────────

export interface Segment {
  axis: "x" | "z";
  c: number;
  a: number;
  b: number;
  roomA?: PlanRoom;
  roomB?: PlanRoom;
}

const k = (n: number) => Math.round(n * 100) / 100;

/** Splits every room edge on shared grid lines so each piece knows the rooms either side of it. */
export function collectSegments(plan: FloorPlan): Segment[] {
  const out: Segment[] = [];
  for (const axis of ["x", "z"] as const) {
    const lines = new Map<number, { a: number; b: number; room: PlanRoom; side: "A" | "B" }[]>();
    for (const r of plan.rooms) {
      const edges =
        axis === "x"
          ? [
              { c: k(r.y), a: r.x, b: r.x + r.w, side: "B" as const },
              { c: k(r.y + r.h), a: r.x, b: r.x + r.w, side: "A" as const },
            ]
          : [
              { c: k(r.x), a: r.y, b: r.y + r.h, side: "B" as const },
              { c: k(r.x + r.w), a: r.y, b: r.y + r.h, side: "A" as const },
            ];
      for (const e of edges) {
        const list = lines.get(e.c) ?? [];
        list.push({ a: k(e.a), b: k(e.b), room: r, side: e.side });
        lines.set(e.c, list);
      }
    }
    for (const [c, list] of lines) {
      const cuts = [...new Set(list.flatMap((e) => [e.a, e.b]))].sort((p, q) => p - q);
      let current: Segment | null = null;
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = cuts[i];
        const b = cuts[i + 1];
        const roomA = list.find((e) => e.side === "A" && e.a <= a && e.b >= b)?.room;
        const roomB = list.find((e) => e.side === "B" && e.a <= a && e.b >= b)?.room;
        if (!roomA && !roomB) {
          current = null;
          continue;
        }
        if (current && current.roomA === roomA && current.roomB === roomB && current.b === a) current.b = b;
        else {
          current = { axis, c, a, b, roomA, roomB };
          out.push(current);
        }
      }
    }
  }
  return out;
}

export function connects(a: PlanRoom, b: PlanRoom) {
  const kinds = [a.kind, b.kind];
  if (kinds.includes("hall")) return true;
  if (kinds.includes("living") && kinds.some((x) => x === "kitchen" || x === "study" || x === "hall")) return true;
  if (kinds.includes("living") && kinds.includes("bed") && /studio/i.test(a.name + b.name)) return true;
  if (kinds.includes("bed") && kinds.some((x) => x === "bath" || x === "store" || x === "kitchen")) return true;
  if (kinds.includes("kitchen") && kinds.some((x) => x === "store" || x === "living")) return true;
  if (kinds.includes("office")) return true;
  if (kinds.includes("retail") || kinds.includes("store")) return kinds.includes("office") || kinds.includes("retail");
  if (kinds.includes("study") && kinds.includes("bed")) return true;
  return false;
}

export function isOpenPlan(a: PlanRoom, b: PlanRoom) {
  const kinds = [a.kind, b.kind];
  return (kinds.includes("living") && kinds.includes("kitchen")) || (kinds.includes("hall") && kinds.includes("living") && /living/i.test(a.name + b.name)) || (kinds.includes("bed") && kinds.includes("kitchen") && /studio/i.test(a.name + b.name));
}

