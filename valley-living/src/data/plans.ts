import type { FloorPlan } from "@/features/marketplace/types";

/**
 * Demonstration floor plans in metres. Rooms tile edge to edge; the 3D viewer
 * builds walls, doors and windows directly from these rectangles.
 */

export const clerkenwellFlat: FloorPlan = {
  label: "Fourth floor",
  rooms: [
    { id: "living", name: "Living / Kitchen", x: 0, y: 0, w: 7.4, h: 5.6, kind: "living" },
    { id: "bed1", name: "Principal bedroom", x: 7.4, y: 0, w: 4.4, h: 4.2, kind: "bed" },
    { id: "ensuite", name: "En suite", x: 7.4, y: 4.2, w: 2.2, h: 2.4, kind: "bath" },
    { id: "hall", name: "Hall", x: 0, y: 5.6, w: 7.4, h: 1.4, kind: "hall" },
    { id: "store", name: "Store", x: 9.6, y: 4.2, w: 2.2, h: 2.4, kind: "store" },
    { id: "bed2", name: "Bedroom 2", x: 0, y: 7.0, w: 4.0, h: 3.4, kind: "bed" },
    { id: "bath", name: "Bathroom", x: 4.0, y: 7.0, w: 3.4, h: 3.4, kind: "bath" },
    { id: "study", name: "Study", x: 7.4, y: 6.6, w: 4.4, h: 3.8, kind: "study" },
  ],
};

export const stokeBishopGround: FloorPlan = {
  label: "Ground floor",
  rooms: [
    { id: "sitting", name: "Sitting room", x: 0, y: 0, w: 4.6, h: 5.2, kind: "living" },
    { id: "hall", name: "Hall", x: 4.6, y: 0, w: 2.0, h: 5.2, kind: "hall" },
    { id: "study", name: "Study", x: 6.6, y: 0, w: 3.2, h: 3.0, kind: "study" },
    { id: "wc", name: "Cloakroom", x: 6.6, y: 3.0, w: 1.6, h: 2.2, kind: "bath" },
    { id: "utility", name: "Utility", x: 8.2, y: 3.0, w: 1.6, h: 2.2, kind: "store" },
    { id: "kitchen", name: "Kitchen / Dining / Family", x: 0, y: 5.2, w: 9.8, h: 5.4, kind: "kitchen" },
    { id: "garden", name: "Garden terrace", x: 0, y: 10.6, w: 9.8, h: 3.0, kind: "garden" },
  ],
};

export const stokeBishopFirst: FloorPlan = {
  label: "First floor",
  rooms: [
    { id: "bed1", name: "Principal bedroom", x: 0, y: 0, w: 4.6, h: 4.4, kind: "bed" },
    { id: "ensuite", name: "En suite", x: 0, y: 4.4, w: 2.4, h: 2.0, kind: "bath" },
    { id: "dress", name: "Dressing", x: 2.4, y: 4.4, w: 2.2, h: 2.0, kind: "store" },
    { id: "landing", name: "Landing", x: 4.6, y: 0, w: 1.8, h: 6.4, kind: "hall" },
    { id: "bed2", name: "Bedroom 2", x: 6.4, y: 0, w: 3.4, h: 3.6, kind: "bed" },
    { id: "bath", name: "Family bathroom", x: 6.4, y: 3.6, w: 3.4, h: 2.8, kind: "bath" },
    { id: "bed3", name: "Bedroom 3", x: 0, y: 6.4, w: 4.6, h: 4.2, kind: "bed" },
    { id: "shower", name: "Shower room", x: 4.6, y: 6.4, w: 1.8, h: 4.2, kind: "bath" },
    { id: "bed4", name: "Bedroom 4", x: 6.4, y: 6.4, w: 3.4, h: 4.2, kind: "bed" },
  ],
};

export const edinburghStudio: FloorPlan = {
  label: "Typical studio",
  rooms: [
    { id: "studio", name: "Studio", x: 0, y: 0, w: 4.2, h: 4.0, kind: "bed" },
    { id: "kitchen", name: "Kitchen", x: 0, y: 4.0, w: 2.4, h: 2.0, kind: "kitchen" },
    { id: "shower", name: "Shower room", x: 2.4, y: 4.0, w: 1.8, h: 2.0, kind: "bath" },
  ],
};

export const leedsOffice: FloorPlan = {
  label: "Third floor suite",
  rooms: [
    { id: "open", name: "Open-plan office", x: 0, y: 0, w: 18.0, h: 14.0, kind: "office" },
    { id: "meet1", name: "Meeting room", x: 18.0, y: 0, w: 6.0, h: 5.0, kind: "office" },
    { id: "meet2", name: "Meeting room", x: 18.0, y: 5.0, w: 6.0, h: 4.0, kind: "office" },
    { id: "tea", name: "Tea point", x: 18.0, y: 9.0, w: 6.0, h: 5.0, kind: "kitchen" },
    { id: "core", name: "Core / WCs", x: 0, y: 14.0, w: 24.0, h: 4.0, kind: "store" },
  ],
};
