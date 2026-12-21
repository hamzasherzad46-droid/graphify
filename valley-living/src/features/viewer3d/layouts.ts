import type { FloorPlan, PlanRoom } from "@/features/marketplace/types";
import { CATALOGUE, type Fabric, type FurnitureType, type PlacedItem, type Style, type Timber } from "./catalogue";

export const CONFIGURATIONS = [
  { id: "furnished", label: "Furnished", note: "A complete, liveable arrangement." },
  { id: "workFromHome", label: "Work from home", note: "Second bedroom and study set up for work." },
  { id: "entertaining", label: "Entertaining", note: "Larger dining, extra seating." },
  { id: "empty", label: "Unfurnished", note: "The empty shell, as surveyed." },
] as const;
export type ConfigurationId = (typeof CONFIGURATIONS)[number]["id"];

interface Defaults {
  style: Style;
  fabric: Fabric;
  timber: Timber;
}

const INSET = 0.12;
let counter = 0;
const uid = (type: string) => `${type}-${(++counter).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/**
 * Generates a furniture arrangement for any floor plan from room kinds and sizes,
 * so every listing with a plan can be explored in 3D without hand-authored scenes.
 */
export function furnish(plan: FloorPlan, config: ConfigurationId, d: Defaults): PlacedItem[] {
  if (config === "empty") return [];
  const items: PlacedItem[] = [];
  const add = (type: FurnitureType, x: number, z: number, rot = 0, over: Partial<PlacedItem> = {}) =>
    items.push({ id: uid(type), type, x: round(x), z: round(z), rot, style: d.style, fabric: d.fabric, timber: d.timber, ...over });

  const beds = plan.rooms.filter((r) => r.kind === "bed").sort((a, b) => area(b) - area(a));
  const secondaryBeds = new Set(beds.slice(1).map((r) => r.id));

  for (const r of plan.rooms) {
    const cx = r.x + r.w / 2;
    const cz = r.y + r.h / 2;
    const top = r.y + INSET;
    const bottom = r.y + r.h - INSET;
    const left = r.x + INSET;
    const right = r.x + r.w - INSET;

    switch (r.kind) {
      case "living": {
        const wide = r.w >= 6.5;
        const lounge = wide ? { ...r, w: r.w * 0.55 } : r;
        const lx = lounge.x + lounge.w / 2;
        const sofa = CATALOGUE.sofa;
        const sofaZ = r.y + r.h - INSET - sofa.d / 2;
        add("rug", lx, sofaZ - 1.25, 0, { fabric: "parchment" });
        add("sofa", lx, sofaZ, 180);
        add("coffeeTable", lx, sofaZ - 1.25);
        if (lounge.w > 3.6) add("armchair", lx + 1.65, sofaZ - 1.25, -90);
        if (config === "entertaining" && lounge.w > 3.6) add("armchair", lx - 1.65, sofaZ - 1.25, 90);
        add("sideboard", lx, top + CATALOGUE.sideboard.d / 2, 0);
        add("floorLamp", left + 0.3, bottom - 0.3);
        add("plant", left + 0.35, top + 0.35);
        if (wide) {
          const dx = r.x + r.w * 0.78;
          diningSet(add, dx, cz, config === "entertaining" ? 8 : 6, r.w * 0.4, r.h);
          if (/kitchen/i.test(r.name)) add("kitchenRun", right - CATALOGUE.kitchenRun.d / 2, top + 1.6, -90);
        }
        break;
      }
      case "kitchen": {
        const run = CATALOGUE.kitchenRun;
        add("kitchenRun", Math.min(left + run.w / 2, cx), top + run.d / 2, 0);
        if (r.w >= 7) add("kitchenRun", left + run.w * 1.5 + 0.02, top + run.d / 2, 0);
        if (area(r) >= 30) add("island", r.x + r.w * 0.35, top + 2.0, 0);
        if (area(r) >= 12) diningSet(add, r.x + r.w * (area(r) >= 30 ? 0.75 : 0.5), r.y + r.h * 0.68, config === "entertaining" ? 8 : r.w > 6 ? 6 : 4, r.w * 0.45, r.h * 0.6);
        break;
      }
      case "bed": {
        const isStudio = /studio/i.test(r.name);
        const small = area(r) < 10 || isStudio;
        const workRoom = config === "workFromHome" && secondaryBeds.has(r.id);
        const bedType: FurnitureType = small ? "singleBed" : "doubleBed";
        const b = CATALOGUE[bedType];
        if (small) {
          add(bedType, left + b.w / 2, top + b.d / 2, 0);
          add("bedside", left + b.w + 0.3, top + 0.25, 0);
          add("desk", right - CATALOGUE.desk.w / 2, bottom - CATALOGUE.desk.d / 2, 180);
          add("deskChair", right - CATALOGUE.desk.w / 2, bottom - CATALOGUE.desk.d - 0.25, 0);
          if (r.w > 3.2) add("wardrobe", right - CATALOGUE.wardrobe.d / 2, top + CATALOGUE.wardrobe.w / 2 + 0.1, -90, { type: "wardrobe" });
        } else {
          const bx = workRoom ? left + b.w / 2 + 0.3 : cx;
          add(bedType, bx, top + b.d / 2, 0);
          add("bedside", bx - b.w / 2 - 0.3, top + 0.25);
          add("bedside", bx + b.w / 2 + 0.3, top + 0.25);
          if (r.w >= 3.3) add("wardrobe", right - CATALOGUE.wardrobe.d / 2, bottom - CATALOGUE.wardrobe.w / 2 - 0.1, -90);
          if (workRoom || area(r) >= 18) {
            add("desk", left + CATALOGUE.desk.w / 2, bottom - CATALOGUE.desk.d / 2, 180);
            add("deskChair", left + CATALOGUE.desk.w / 2, bottom - CATALOGUE.desk.d - 0.25, 0);
          } else add("rug", bx, top + b.d * 0.75, 0, { fabric: "oatmeal" });
        }
        break;
      }
      case "study": {
        add("desk", cx, top + CATALOGUE.desk.d / 2, 0);
        add("deskChair", cx, top + CATALOGUE.desk.d + 0.3, 180);
        if (r.w > 2.6) add("bookcase", right - CATALOGUE.bookcase.d / 2, cz + 0.3, -90);
        if (config === "workFromHome" && r.h > 3) {
          add("desk", cx, bottom - CATALOGUE.desk.d / 2, 180);
          add("deskChair", cx, bottom - CATALOGUE.desk.d - 0.3, 0);
        } else if (area(r) > 9) add("armchair", left + 0.55, bottom - 0.55, 135);
        add("plant", left + 0.3, top + 0.3);
        break;
      }
      case "bath": {
        if (r.w >= 1.75 && r.h >= 1.9 && area(r) >= 4.5) add("bath", left + CATALOGUE.bath.w / 2, bottom - CATALOGUE.bath.d / 2, 180);
        add("basin", right - 0.35, top + CATALOGUE.basin.d / 2, 0);
        add("wc", left + 0.3, top + CATALOGUE.wc.d / 2, 0);
        break;
      }
      case "hall": {
        if (r.w > 1.6 && r.h > 1.2) add("sideboard", cx, top + CATALOGUE.sideboard.d / 2 - 0.05, 0, { type: r.w > 3 ? "sideboard" : "bedside" });
        break;
      }
      case "office": {
        if (r.w * r.h > 60) {
          const cols = Math.floor((r.w - 2) / 3.2);
          const rows = Math.floor((r.h - 2) / 2.4);
          for (let i = 0; i < cols; i++)
            for (let j = 0; j < rows; j++) {
              const x = left + 1.6 + i * 3.2;
              const z = top + 1.2 + j * 2.4;
              add("desk", x, z, 0);
              add("deskChair", x, z + 0.65, 180);
            }
        } else {
          add("meetingTable", cx, cz, r.w > r.h ? 0 : 90);
          const n = 3;
          for (let i = 0; i < n; i++) {
            const off = (i - (n - 1) / 2) * 0.85;
            if (r.w > r.h) {
              add("chair", cx + off, cz - 0.95, 0);
              add("chair", cx + off, cz + 0.95, 180);
            } else {
              add("chair", cx - 0.95, cz + off, 90);
              add("chair", cx + 0.95, cz + off, -90);
            }
          }
        }
        break;
      }
      case "garden": {
        add("outdoorTable", cx, cz, 0, { timber: "oak" });
        add("chair", cx - 0.5, cz - 0.7, 0, { timber: "oak", fabric: "slate" });
        add("chair", cx + 0.5, cz - 0.7, 0, { timber: "oak", fabric: "slate" });
        add("chair", cx - 0.5, cz + 0.7, 180, { timber: "oak", fabric: "slate" });
        add("chair", cx + 0.5, cz + 0.7, 180, { timber: "oak", fabric: "slate" });
        add("plant", left + 0.4, top + 0.4);
        add("plant", right - 0.4, top + 0.4);
        break;
      }
      default:
        break;
    }
  }
  return items.filter((it) => insidePlan(plan, it));
}

function diningSet(
  add: (type: FurnitureType, x: number, z: number, rot?: number, over?: Partial<PlacedItem>) => void,
  x: number,
  z: number,
  seats: number,
  maxW: number,
  maxH: number,
) {
  const long = seats > 4 && maxW > 2.6;
  const rotated = !long && maxH > maxW;
  add("diningTable", x, z, rotated ? 90 : 0);
  const perSide = Math.max(1, Math.floor(seats / 2));
  const span = long ? 1.4 : 0.9;
  for (let i = 0; i < perSide; i++) {
    const off = perSide === 1 ? 0 : -span / 2 + (span / (perSide - 1)) * i;
    if (rotated) {
      add("chair", x - 0.65, z + off, 90);
      add("chair", x + 0.65, z + off, -90);
    } else {
      add("chair", x + off, z - 0.65, 0);
      add("chair", x + off, z + 0.65, 180);
    }
  }
}

function area(r: PlanRoom) {
  return r.w * r.h;
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

export function planBounds(plan: FloorPlan) {
  const maxX = Math.max(...plan.rooms.map((r) => r.x + r.w));
  const maxZ = Math.max(...plan.rooms.map((r) => r.y + r.h));
  return { w: maxX, d: maxZ };
}

function insidePlan(plan: FloorPlan, it: PlacedItem) {
  const b = planBounds(plan);
  return it.x > 0 && it.z > 0 && it.x < b.w && it.z < b.d;
}

export function roomAt(plan: FloorPlan, x: number, z: number): PlanRoom | undefined {
  return plan.rooms.find((r) => x >= r.x && x <= r.x + r.w && z >= r.y && z <= r.y + r.h);
}
