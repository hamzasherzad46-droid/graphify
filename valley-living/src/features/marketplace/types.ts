/**
 * Marketplace domain model. Mirrors `supabase/schema.sql` so the demo data source
 * and a live Supabase source are interchangeable behind `repository.ts`.
 */

export type CategoryId = "academic" | "homes" | "apartments" | "commercial";

export type PropertyType =
  // Academic
  | "Purpose-built student accommodation"
  | "Student studio"
  | "Shared student house"
  // Homes
  | "Detached house"
  | "Semi-detached house"
  | "Terraced house"
  // Apartments
  | "Flat"
  | "Penthouse"
  | "Serviced apartment"
  // Commercial
  | "Office"
  | "Retail unit"
  | "Warehouse"
  | "Industrial unit";

export type Tenure = "sale" | "rent";

/** How the price is quoted. */
export type PriceBasis = "guide" | "offers-over" | "pcm" | "pppw" | "per-annum";

export interface Photo {
  src: string;
  alt: string;
  /** Photographer / licence line, shown in the gallery and on /credits. */
  credit?: string;
  creditUrl?: string;
}

/** Floor-plan rooms, in metres, origin at the top-left of the plan. Also drives the 3D model. */
export interface PlanRoom {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind?: "living" | "kitchen" | "bed" | "bath" | "hall" | "study" | "garden" | "office" | "store" | "retail";
}

export interface FloorPlan {
  label: string;
  rooms: PlanRoom[];
}

export interface Property {
  id: string;
  slug: string;
  title: string;
  category: CategoryId;
  type: PropertyType;
  tenure: Tenure;
  price: number;
  priceBasis: PriceBasis;
  location: {
    area: string;
    town: string;
    region: string;
    postcodeDistrict: string;
    lat: number;
    lng: number;
  };
  bedrooms: number;
  bathrooms: number;
  receptions: number;
  /** Internal area in square feet. */
  areaSqFt: number;
  epc?: "A" | "B" | "C" | "D" | "E";
  councilTax?: string;
  features: {
    garden: boolean;
    parking: boolean;
    garage: boolean;
    furnished: boolean;
    petsAllowed: boolean;
    outdoorSpace: boolean;
    lift: boolean;
    billsIncluded: boolean;
    concierge: boolean;
  };
  /** Proximity facts used by search; distances in miles. */
  nearby: {
    station: { name: string; miles: number };
    schools?: { goodOrOutstandingWithin1Mile: number };
    university?: { name: string; miles: number };
  };
  summary: string;
  description: string[];
  highlights: string[];
  photos: Photo[];
  floorPlans: FloorPlan[];
  /** Interactive 3D model available (rendered from the floor plan). */
  has3D: boolean;
  /** Paid placement. Always labelled, never mixed silently into organic results. */
  sponsored: boolean;
  /** Agent / operator marketing the property. */
  marketedBy: string;
  availableFrom?: string;
  /** Every bundled listing is demonstration data. Live listings set this to false. */
  demo: boolean;
}

export interface Category {
  id: CategoryId;
  name: string;
  strapline: string;
  types: string[];
  image: Photo;
}
