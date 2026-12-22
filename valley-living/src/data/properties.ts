import type { Property } from "@/features/marketplace/types";
import { photos } from "./media";
import * as plans from "./plans";

/**
 * DEMONSTRATION LISTINGS.
 * None of these properties is available. Streets and towns are real so that the
 * search and location features behave realistically; buildings, prices, specifications
 * and marketing agents are illustrative. Every record carries `demo: true` and the UI
 * labels it as such wherever it appears.
 */

const noFeatures = {
  garden: false,
  parking: false,
  garage: false,
  furnished: false,
  petsAllowed: false,
  outdoorSpace: false,
  lift: false,
  billsIncluded: false,
  concierge: false,
};

export const properties: Property[] = [
  // ─── ACADEMIC ───────────────────────────────────────────────────────────
  {
    id: "vl-0102",
    slug: "newington-studios-edinburgh",
    title: "Newington Studios",
    category: "academic",
    type: "Student studio",
    tenure: "rent",
    price: 289,
    priceBasis: "pppw",
    location: { area: "Newington", town: "Edinburgh", region: "Lothian", postcodeDistrict: "EH8", lat: 55.9398, lng: -3.1812 },
    bedrooms: 1,
    bathrooms: 1,
    receptions: 0,
    areaSqFt: 258,
    epc: "B",
    features: { ...noFeatures, furnished: true, lift: true, billsIncluded: true },
    nearby: {
      station: { name: "Edinburgh Waverley", miles: 1.4 },
      university: { name: "University of Edinburgh, Central Area", miles: 0.4 },
    },
    summary: "Twenty-two postgraduate studios behind a sandstone tenement façade, close to the Meadows.",
    description: [
      "A small, quiet building intended for postgraduate and final-year students. The sandstone street elevation has been retained; behind it, a new timber-framed block wraps a planted courtyard.",
      "Studios are arranged with a separate kitchen and shower room, leaving the main room clear for a double bed, a desk and a reading chair. The Meadows and the University's Central Area are a short walk away.",
    ],
    highlights: ["Postgraduate only", "Separate kitchen", "Courtyard garden", "Bills included"],
    photos: photos.newington,
    floorPlans: [plans.edinburghStudio],
    has3D: true,
    sponsored: false,
    marketedBy: "Valley Living (demonstration)",
    availableFrom: "August 2027",
    demo: true,
  },

  // ─── HOMES ──────────────────────────────────────────────────────────────
  {
    id: "vl-0201",
    slug: "stoke-park-road-stoke-bishop-bristol",
    title: "Stoke Park Road",
    category: "homes",
    type: "Semi-detached house",
    tenure: "sale",
    price: 925000,
    priceBasis: "guide",
    location: { area: "Stoke Bishop", town: "Bristol", region: "South West", postcodeDistrict: "BS9", lat: 51.4878, lng: -2.6260 },
    bedrooms: 4,
    bathrooms: 3,
    receptions: 3,
    areaSqFt: 2140,
    epc: "C",
    councilTax: "Band F",
    features: { ...noFeatures, garden: true, parking: true, outdoorSpace: true, petsAllowed: true },
    nearby: {
      station: { name: "Sea Mills", miles: 0.9 },
      schools: { goodOrOutstandingWithin1Mile: 4 },
    },
    summary: "An Edwardian semi-detached family house with a south-facing garden and off-street parking for two cars.",
    description: [
      "A generous Edwardian house on one of Stoke Bishop's quieter roads, with the Downs and Blaise Castle estate both within a short drive. The house was extended to the rear in 2019 to create a kitchen, dining and family room running the full width of the plot.",
      "On the first floor are four double bedrooms, including a principal suite with dressing area and en-suite, a family bathroom and a separate shower room. The south-facing garden is laid to lawn with a stone terrace, and the driveway takes two cars.",
      "Four primary and secondary schools rated Good or Outstanding are within a mile.",
    ],
    highlights: ["South-facing garden", "Driveway for two cars", "Three bath and shower rooms", "Four schools rated Good or Outstanding within a mile"],
    photos: photos.stokeBishop,
    floorPlans: [plans.stokeBishopGround, plans.stokeBishopFirst],
    has3D: true,
    sponsored: false,
    marketedBy: "Valley Living (demonstration)",
    demo: true,
  },

  // ─── APARTMENTS ─────────────────────────────────────────────────────────
  {
    id: "vl-0301",
    slug: "clerkenwell-close-london",
    title: "Clerkenwell Close",
    category: "apartments",
    type: "Flat",
    tenure: "sale",
    price: 1150000,
    priceBasis: "guide",
    location: { area: "Clerkenwell", town: "London", region: "Greater London", postcodeDistrict: "EC1R", lat: 51.5235, lng: -0.1059 },
    bedrooms: 2,
    bathrooms: 2,
    receptions: 1,
    areaSqFt: 1205,
    epc: "C",
    councilTax: "Band F",
    features: { ...noFeatures, lift: true, outdoorSpace: false },
    nearby: {
      station: { name: "Farringdon (Elizabeth line)", miles: 0.4 },
      schools: { goodOrOutstandingWithin1Mile: 3 },
    },
    summary: "A two-bedroom, two-bathroom apartment with a separate study in a converted Victorian warehouse.",
    description: [
      "The apartment sits on the fourth floor of a converted brick warehouse, a short walk from Farringdon's Elizabeth line station. Exposed brick, a polished concrete floor and 3.1-metre ceilings give the principal room its character; steel-framed windows run along two walls.",
      "The principal bedroom has an en-suite shower room and a storage room off it. A second bedroom, a family bathroom and a separate study complete the plan. The building has a lift and a porter during weekday hours. Share of freehold, with 974 years remaining.",
    ],
    highlights: ["3.1-metre ceilings", "Separate study", "0.4 miles to the Elizabeth line", "Share of freehold"],
    photos: photos.clerkenwell,
    floorPlans: [plans.clerkenwellFlat],
    has3D: true,
    sponsored: false,
    marketedBy: "Valley Living (demonstration)",
    demo: true,
  },

  // ─── COMMERCIAL ─────────────────────────────────────────────────────────
  {
    id: "vl-0401",
    slug: "wellington-place-office-leeds",
    title: "Wellington Place, Third Floor",
    category: "commercial",
    type: "Office",
    tenure: "rent",
    price: 117600,
    priceBasis: "per-annum",
    location: { area: "Wellington Place", town: "Leeds", region: "West Yorkshire", postcodeDistrict: "LS1", lat: 53.7963, lng: -1.5592 },
    bedrooms: 0,
    bathrooms: 0,
    receptions: 0,
    areaSqFt: 4650,
    epc: "A",
    features: { ...noFeatures, lift: true, parking: true },
    nearby: { station: { name: "Leeds", miles: 0.4 } },
    summary: "A 4,650 sq ft Category A office floor with two meeting rooms and six parking spaces.",
    description: [
      "A complete third-floor suite in a BREEAM Excellent building a few minutes from Leeds station. Delivered to Category A with raised floors, LED lighting and four-pipe fan coil air conditioning.",
      "Offered on a new full repairing and insuring lease for a term to be agreed, at £25.29 per sq ft. Six car parking spaces and 30 cycle spaces are included.",
    ],
    highlights: ["Category A", "EPC A, BREEAM Excellent", "Six parking spaces", "0.4 miles to Leeds station"],
    photos: photos.leedsOffice,
    floorPlans: [plans.leedsOffice],
    has3D: false,
    sponsored: false,
    marketedBy: "Valley Living (demonstration)",
    demo: true,
  },
];
