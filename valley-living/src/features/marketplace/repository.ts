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
  return demoProperties.slice(0, 4);
}

export function knownTowns(): string[] {
  return [...new Set(demoProperties.map((p) => p.location.town))].sort();
}

/** Other listings in the same category or, when there are none, from the rest of the site. */
export function relatedProperties(p: Property, n = 3): { sameCategory: boolean; items: Property[] } {
  const others = demoProperties.filter((q) => q.id !== p.id);
  const same = others.filter((q) => q.category === p.category);
  return { sameCategory: same.length > 0, items: (same.length ? same : others).slice(0, n) };
}
