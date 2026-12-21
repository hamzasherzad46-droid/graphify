import type { Category } from "@/features/marketplace/types";
import { sitePhoto } from "./media";

export const categories: Category[] = [
  {
    id: "academic",
    name: "Academic",
    strapline: "Student accommodation chosen for location, management and build quality.",
    types: ["Student accommodation", "Purpose-built student accommodation", "Student studios", "Shared student houses"],
    image: sitePhoto("category-academic.jpg", "Victorian stone villas on a city street"),
  },
  {
    id: "homes",
    name: "Homes",
    strapline: "Family houses, from Georgian terraces to detached villas.",
    types: ["Family houses", "Detached properties", "Semi-detached properties", "Terraced houses"],
    image: sitePhoto("category-homes.jpg", "Red-brick Victorian terraced houses"),
  },
  {
    id: "apartments",
    name: "Apartments",
    strapline: "Flats, penthouses and serviced apartments in city centres.",
    types: ["Flats", "Penthouses", "Serviced apartments", "Luxury apartments"],
    image: sitePhoto("category-apartments.jpg", "Modern apartment building beside the water"),
  },
  {
    id: "commercial",
    name: "Commercial",
    strapline: "Offices, shops, warehouses and industrial space.",
    types: ["Offices", "Retail units", "Warehouses", "Industrial properties"],
    image: sitePhoto("category-commercial.jpg", "Glazed office building on a waterfront"),
  },
];

export function categoryById(id: string) {
  return categories.find((c) => c.id === id);
}
