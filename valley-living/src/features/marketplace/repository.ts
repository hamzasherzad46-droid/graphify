import { properties as demoProperties } from "@/data/properties";
import type { CategoryId, Property } from "./types";

/**
 * Listing access. The site is statically generated from the bundled demonstration data.
 * When Supabase holds live listings, swap these functions for queries against the
 * `properties` table (see supabase/schema.sql); every caller goes through this module.
 */

export function allProperties(): Property[] {
  return demoProperties;
}

export function propertyBySlug(slug: string): Property | undefined {
  return demoProperties.find((p) => p.slug === slug);
}

export function propertiesInCategory(category: CategoryId): Property[] {
  return demoProperties.filter((p) => p.category === category);
}

export function featuredProperties(): Property[] {
  const slugs = ["stoke-park-road-stoke-bishop-bristol", "clerkenwell-close-london", "lauriston-penthouse-edinburgh", "fernhill-house-harrogate"];
  return slugs.map((s) => propertyBySlug(s)).filter((p): p is Property => Boolean(p));
}

export function knownTowns(): string[] {
  return [...new Set(demoProperties.map((p) => p.location.town))].sort();
}

export function relatedProperties(p: Property, n = 3): Property[] {
  return demoProperties.filter((q) => q.id !== p.id && q.category === p.category).slice(0, n);
}
