/** Furniture catalogue, styles and finishes for the 3D viewer. Dimensions in metres (width × depth × height). */

export type FurnitureType =
  | "sofa"
  | "armchair"
  | "coffeeTable"
  | "diningTable"
  | "chair"
  | "doubleBed"
  | "singleBed"
  | "bedside"
  | "wardrobe"
  | "desk"
  | "deskChair"
  | "sideboard"
  | "bookcase"
  | "rug"
  | "floorLamp"
  | "plant"
  | "kitchenRun"
  | "island"
  | "bath"
  | "basin"
  | "wc"
  | "meetingTable"
  | "outdoorTable";

export type Style = "contemporary" | "midcentury" | "classic";
export type Fabric = "oatmeal" | "moss" | "slate" | "ochre" | "parchment";
export type Timber = "oak" | "walnut" | "ash" | "ebonised";

export interface FurnitureSpec {
  type: FurnitureType;
  label: string;
  w: number;
  d: number;
  h: number;
  /** Shown in the "Add furniture" palette. Fixtures (kitchen, bathroom) are placed by layouts only. */
  addable: boolean;
  usesFabric: boolean;
  usesTimber: boolean;
  /** Fixed items can be moved but not restyled (sanitaryware, kitchens). */
  fixture?: boolean;
}

export const CATALOGUE: Record<FurnitureType, FurnitureSpec> = {
  sofa: { type: "sofa", label: "Sofa", w: 2.2, d: 0.95, h: 0.8, addable: true, usesFabric: true, usesTimber: true },
  armchair: { type: "armchair", label: "Armchair", w: 0.85, d: 0.85, h: 0.8, addable: true, usesFabric: true, usesTimber: true },
  coffeeTable: { type: "coffeeTable", label: "Coffee table", w: 1.1, d: 0.6, h: 0.4, addable: true, usesFabric: false, usesTimber: true },
  diningTable: { type: "diningTable", label: "Dining table", w: 1.8, d: 0.9, h: 0.75, addable: true, usesFabric: false, usesTimber: true },
  chair: { type: "chair", label: "Dining chair", w: 0.46, d: 0.5, h: 0.82, addable: true, usesFabric: true, usesTimber: true },
  doubleBed: { type: "doubleBed", label: "Double bed", w: 1.6, d: 2.1, h: 1.0, addable: true, usesFabric: true, usesTimber: true },
  singleBed: { type: "singleBed", label: "Single bed", w: 1.0, d: 2.05, h: 0.95, addable: true, usesFabric: true, usesTimber: true },
  bedside: { type: "bedside", label: "Bedside table", w: 0.45, d: 0.4, h: 0.5, addable: true, usesFabric: false, usesTimber: true },
  wardrobe: { type: "wardrobe", label: "Wardrobe", w: 1.5, d: 0.6, h: 2.1, addable: true, usesFabric: false, usesTimber: true },
  desk: { type: "desk", label: "Desk", w: 1.4, d: 0.7, h: 0.74, addable: true, usesFabric: false, usesTimber: true },
  deskChair: { type: "deskChair", label: "Desk chair", w: 0.55, d: 0.55, h: 0.85, addable: true, usesFabric: true, usesTimber: true },
  sideboard: { type: "sideboard", label: "Sideboard", w: 1.6, d: 0.45, h: 0.75, addable: true, usesFabric: false, usesTimber: true },
  bookcase: { type: "bookcase", label: "Bookcase", w: 1.0, d: 0.35, h: 1.9, addable: true, usesFabric: false, usesTimber: true },
  rug: { type: "rug", label: "Rug", w: 2.4, d: 1.7, h: 0.01, addable: true, usesFabric: true, usesTimber: false },
  floorLamp: { type: "floorLamp", label: "Floor lamp", w: 0.4, d: 0.4, h: 1.6, addable: true, usesFabric: true, usesTimber: true },
  plant: { type: "plant", label: "Plant", w: 0.5, d: 0.5, h: 1.1, addable: true, usesFabric: false, usesTimber: false },
  kitchenRun: { type: "kitchenRun", label: "Kitchen run", w: 3.0, d: 0.62, h: 0.92, addable: false, usesFabric: false, usesTimber: true, fixture: true },
  island: { type: "island", label: "Kitchen island", w: 2.0, d: 0.95, h: 0.92, addable: true, usesFabric: false, usesTimber: true },
  bath: { type: "bath", label: "Bath", w: 1.7, d: 0.75, h: 0.56, addable: false, usesFabric: false, usesTimber: false, fixture: true },
  basin: { type: "basin", label: "Basin", w: 0.6, d: 0.45, h: 0.85, addable: false, usesFabric: false, usesTimber: true, fixture: true },
  wc: { type: "wc", label: "WC", w: 0.38, d: 0.62, h: 0.78, addable: false, usesFabric: false, usesTimber: false, fixture: true },
  meetingTable: { type: "meetingTable", label: "Meeting table", w: 3.0, d: 1.2, h: 0.74, addable: true, usesFabric: false, usesTimber: true },
  outdoorTable: { type: "outdoorTable", label: "Garden table", w: 1.4, d: 0.8, h: 0.73, addable: true, usesFabric: false, usesTimber: true },
};

export const STYLES: { id: Style; label: string }[] = [
  { id: "contemporary", label: "Contemporary" },
  { id: "midcentury", label: "Mid-century" },
  { id: "classic", label: "Classic English" },
];

export const FABRICS: { id: Fabric; label: string; hex: string }[] = [
  { id: "oatmeal", label: "Oatmeal linen", hex: "#cbc1ae" },
  { id: "parchment", label: "Parchment bouclé", hex: "#e2dccd" },
  { id: "moss", label: "Moss wool", hex: "#5e6651" },
  { id: "slate", label: "Slate felt", hex: "#565c61" },
  { id: "ochre", label: "Ochre velvet", hex: "#a8864d" },
];

export const TIMBERS: { id: Timber; label: string; hex: string }[] = [
  { id: "oak", label: "Natural oak", hex: "#b48d5e" },
  { id: "ash", label: "Pale ash", hex: "#d3c2a2" },
  { id: "walnut", label: "Walnut", hex: "#5d4231" },
  { id: "ebonised", label: "Ebonised oak", hex: "#2e2c2a" },
];

export const FLOORS = [
  { id: "oak", label: "Oak boards" },
  { id: "limestone", label: "Limestone" },
  { id: "concrete", label: "Polished concrete" },
] as const;
export type FloorFinish = (typeof FLOORS)[number]["id"];

export const WALLS = [
  { id: "white", label: "Architectural white", hex: "#f2f1ec" },
  { id: "parchment", label: "Parchment", hex: "#e4dfd2" },
  { id: "stone", label: "Stone grey", hex: "#c9ccc8" },
  { id: "olive", label: "Deep olive", hex: "#59604f" },
] as const;
export type WallFinish = (typeof WALLS)[number]["id"];

export interface PlacedItem {
  id: string;
  type: FurnitureType;
  style: Style;
  fabric: Fabric;
  timber: Timber;
  /** Centre position in plan metres (x right, z down). */
  x: number;
  z: number;
  /** Rotation in degrees; 0 faces +z (down the plan). */
  rot: number;
}

export function footprint(item: Pick<PlacedItem, "type" | "rot">) {
  const s = CATALOGUE[item.type];
  const quarter = Math.round(((item.rot % 360) + 360) % 360 / 90) % 2 === 1;
  return quarter ? { w: s.d, d: s.w } : { w: s.w, d: s.d };
}
