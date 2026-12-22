export type StudioOptionId =
  | "singleStorey"
  | "doubleStorey"
  | "kitchen"
  | "conservatory"
  | "bedroom"
  | "garage"
  | "loft"
  | "interior"
  | "windows";

export type StudioView = "front" | "rear" | "plan";

export interface StudioOption {
  id: StudioOptionId;
  label: string;
  /** Fits a third of a phone screen. */
  short: string;
  description: string;
  /** Indicative gross internal area added, in m², derived from the drawing. */
  addsArea: number;
  /** Options that occupy the same part of the building. */
  excludes?: StudioOptionId[];
  requires?: StudioOptionId[];
  bestView: StudioView;
  /** Typical consenting route in England. General guidance only, never advice for a specific property. */
  route: "Often permitted development" | "Usually needs planning permission" | "Depends on scale and location" | "Usually no planning permission";
}

export const STUDIO_OPTIONS: StudioOption[] = [
  {
    id: "singleStorey",
    label: "Single-storey side extension",
    short: "Side, 1 storey",
    description: "A flat-roofed side extension with a parapet, set back from the front wall.",
    addsArea: 23,
    bestView: "front",
    route: "Depends on scale and location",
  },
  {
    id: "doubleStorey",
    label: "Double-storey side extension",
    short: "Side, 2 storey",
    description: "Two storeys on the opposite side, with a lowered ridge so the original house still reads first.",
    addsArea: 40,
    bestView: "front",
    route: "Usually needs planning permission",
  },
  {
    id: "kitchen",
    label: "Kitchen extension",
    short: "Kitchen",
    description: "A full-width rear extension with steel-framed glazing and a roof lantern over the kitchen.",
    addsArea: 32,
    excludes: ["conservatory"],
    bestView: "rear",
    route: "Depends on scale and location",
  },
  {
    id: "conservatory",
    label: "Conservatory",
    short: "Conservatory",
    description: "A glazed lean-to on part of the rear elevation, opening from the dining room.",
    addsArea: 12,
    excludes: ["kitchen"],
    bestView: "rear",
    route: "Often permitted development",
  },
  {
    id: "bedroom",
    label: "Additional bedroom",
    short: "Bedroom",
    description: "A first-floor bedroom built over the single-storey side extension.",
    addsArea: 18,
    requires: ["singleStorey"],
    bestView: "front",
    route: "Usually needs planning permission",
  },
  {
    id: "garage",
    label: "Garage",
    short: "Garage",
    description: "A single attached garage with a pitched roof and timber doors.",
    addsArea: 17,
    bestView: "front",
    route: "Depends on scale and location",
  },
  {
    id: "loft",
    label: "Loft conversion",
    short: "Loft",
    description: "Rooflights to the front slope and a rear dormer, adding a bedroom and shower room.",
    addsArea: 28,
    bestView: "rear",
    route: "Often permitted development",
  },
  {
    id: "interior",
    label: "Interior renovation",
    short: "Interior",
    description: "The wall between kitchen and dining removed to make one room, with an island.",
    addsArea: 0,
    bestView: "plan",
    route: "Usually no planning permission",
  },
  {
    id: "windows",
    label: "Window and door changes",
    short: "Windows",
    description: "Replacement timber sash windows and a painted front door with a fanlight.",
    addsArea: 0,
    bestView: "front",
    route: "Depends on scale and location",
  },
];

export function toggleOption(current: Set<StudioOptionId>, id: StudioOptionId): Set<StudioOptionId> {
  const next = new Set(current);
  const opt = STUDIO_OPTIONS.find((o) => o.id === id)!;
  if (next.has(id)) {
    next.delete(id);
    // Remove anything that depended on it.
    for (const o of STUDIO_OPTIONS) if (o.requires?.includes(id)) next.delete(o.id);
  } else {
    next.add(id);
    opt.excludes?.forEach((x) => next.delete(x));
    opt.requires?.forEach((x) => next.add(x));
  }
  return next;
}
