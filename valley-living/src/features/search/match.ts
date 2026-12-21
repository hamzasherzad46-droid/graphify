import type { Property } from "@/features/marketplace/types";
import { formatGBP, formatPrice } from "@/lib/format";
import { numberWord, type Criteria } from "./interpret";

export interface MatchResult {
  property: Property;
  /** 0–1: share of the stated requirements this listing meets. */
  score: number;
  reasons: string[];
  compromises: string[];
}

export interface SearchOutcome {
  criteria: Criteria;
  /** Organic results, ranked only by how well they meet the brief. */
  matches: MatchResult[];
  /** Paid placements that also meet the brief. Shown separately and labelled. */
  sponsored: MatchResult[];
  /** Assumptions made while interpreting, shown to the user. */
  assumptions: string[];
  /** Listings excluded outright, with the reason (e.g. wrong category or tenure). */
  excludedCount: number;
}

const MIN_SCORE = 0.5;

function pluralise(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Compare a budget with a listing price, only when both use the same basis. */
function priceComparable(c: Criteria, p: Property): boolean {
  if (!c.maxPrice) return false;
  const basis = c.budgetBasis;
  if (!basis) {
    // Infer from magnitude: large sums are purchase or annual figures; small sums are rents.
    if (p.priceBasis === "guide" || p.priceBasis === "offers-over") return c.maxPrice >= 50_000;
    if (p.priceBasis === "per-annum") return c.maxPrice >= 10_000;
    if (p.priceBasis === "pcm") return c.maxPrice >= 500 && c.maxPrice < 50_000;
    return c.maxPrice < 1_000;
  }
  if (basis === "total") return p.priceBasis === "guide" || p.priceBasis === "offers-over";
  return basis === p.priceBasis;
}

export function scoreProperty(c: Criteria, p: Property): MatchResult | null {
  // Hard constraints: category, explicit type, tenure and location are not compromised on.
  if (c.category && p.category !== c.category) return null;
  if (c.tenure && p.tenure !== c.tenure) return null;
  if (c.towns?.length && !c.towns.includes(p.location.town)) return null;

  const reasons: string[] = [];
  const compromises: string[] = [];
  let met = 0;
  let total = 0;
  const check = (ok: boolean, reason: string, compromise: string, weight = 1) => {
    total += weight;
    if (ok) {
      met += weight;
      reasons.push(reason);
    } else {
      compromises.push(compromise);
    }
  };

  if (c.types?.length) {
    const ok = c.types.includes(p.type);
    check(ok, `${p.type}, as requested`, `${p.type} rather than ${c.types.map((t) => t.toLowerCase()).join(" or ")}`, 1.5);
  }

  if (c.towns?.length) reasons.push(`In ${p.location.area}, ${p.location.town}`);

  if (c.minBedrooms) {
    const diff = p.bedrooms - c.minBedrooms;
    check(
      diff >= 0,
      diff === 0 ? `${pluralise(p.bedrooms, "bedroom")}, as requested` : `${pluralise(p.bedrooms, "bedroom")}, ${numberWord(diff)} more than requested`,
      `${pluralise(p.bedrooms, "bedroom")}, ${numberWord(-diff)} fewer than the ${numberWord(c.minBedrooms)} requested`,
      2,
    );
  }

  if (c.minBathrooms) {
    const diff = p.bathrooms - c.minBathrooms;
    check(
      diff >= 0,
      `${pluralise(p.bathrooms, "bathroom")}${diff === 0 ? ", as requested" : ""}`,
      `${pluralise(p.bathrooms, "bathroom")}, ${numberWord(-diff)} fewer than the ${numberWord(c.minBathrooms)} requested`,
      1.5,
    );
  }

  if (c.maxPrice && priceComparable(c, p)) {
    const ok = p.price <= c.maxPrice;
    const over = p.price - c.maxPrice;
    check(
      ok,
      `${formatPrice(p, true)}, within your budget of ${formatGBP(c.maxPrice)}`,
      `${formatPrice(p, true)}, ${formatGBP(over)} (${Math.round((over / c.maxPrice) * 100)}%) above your budget`,
      2,
    );
  }

  if (c.minAreaSqFt) {
    check(
      p.areaSqFt >= c.minAreaSqFt,
      `${p.areaSqFt.toLocaleString("en-GB")} sq ft`,
      `${p.areaSqFt.toLocaleString("en-GB")} sq ft, below the ${c.minAreaSqFt.toLocaleString("en-GB")} sq ft requested`,
    );
  }

  const f = p.features;
  if (c.garden) check(f.garden, "Private garden", "No private garden");
  if (c.parking) check(f.parking || f.garage, f.garage ? "Off-street parking and garage" : "Off-street parking", p.category === "homes" ? "No off-street parking (street or permit parking only)" : "No parking included");
  if (c.garage) check(f.garage, "Garage", "No garage");
  if (c.outdoorSpace) check(f.outdoorSpace, f.garden ? "Private outdoor space" : "Terrace or balcony", "No private outdoor space");
  if (c.petsAllowed) check(f.petsAllowed, "Pets considered", "Pets not permitted, or not confirmed by the landlord");
  if (c.furnished) check(f.furnished, "Furnished", "Unfurnished");
  if (c.billsIncluded) check(f.billsIncluded, "Bills included in the rent", "Bills are not included");
  if (c.lift) check(f.lift, "Lift access", "No lift");
  if (c.concierge) check(f.concierge, "Concierge or on-site team", "No concierge");

  if (c.goodSchools) {
    const n = p.nearby.schools?.goodOrOutstandingWithin1Mile ?? 0;
    check(
      n >= 2,
      `${numberWord(n).replace(/^./, (s) => s.toUpperCase())} schools rated Good or Outstanding within a mile`,
      n ? `Only ${numberWord(n)} school rated Good or Outstanding within a mile` : "No school data recorded for this listing",
    );
  }

  if (c.nearStation) {
    const s = p.nearby.station;
    check(s.miles <= 1, `${s.miles} miles to ${s.name}`, `${s.miles} miles to the nearest station (${s.name})`);
  }

  if (c.nearUniversity) {
    const u = p.nearby.university;
    check(!!u && u.miles <= 1, u ? `${u.miles} miles to the ${u.name}` : "", u ? `${u.miles} miles to the ${u.name}` : "No university nearby");
  }

  if (c.has3D) check(p.has3D, "Interactive 3D model available", "No 3D model yet");

  // Category-only searches still need a reason to show the listing.
  if (total === 0) {
    reasons.unshift(`${p.type} in ${p.location.town}`);
    return { property: p, score: 1, reasons, compromises };
  }

  return { property: p, score: met / total, reasons, compromises };
}

export function search(criteria: Criteria, listings: Property[]): Omit<SearchOutcome, "assumptions"> {
  const scored: MatchResult[] = [];
  let excludedCount = 0;
  for (const p of listings) {
    const r = scoreProperty(criteria, p);
    if (!r) excludedCount++;
    else if (r.score >= MIN_SCORE) scored.push(r);
  }
  const rank = (a: MatchResult, b: MatchResult) => b.score - a.score || a.compromises.length - b.compromises.length || a.property.price - b.property.price;
  return {
    criteria,
    matches: scored.filter((r) => !r.property.sponsored).sort(rank),
    sponsored: scored.filter((r) => r.property.sponsored).sort(rank),
    excludedCount,
  };
}

export function assumptionsFor(c: Criteria, query: string): string[] {
  const out: string[] = [];
  if (c.householdSize && c.minBedrooms && !/\bbed/.test(query.toLowerCase())) {
    out.push(`A household of ${numberWord(c.householdSize)} usually needs at least ${numberWord(c.minBedrooms)} bedrooms, so I looked for ${c.minBedrooms} or more.`);
  }
  if (c.goodSchools) out.push("“Good schools” is read as at least two schools rated Good or Outstanding within a mile, from the data recorded on each listing.");
  if (c.maxPrice && !c.budgetBasis) out.push(`Your budget of ${formatGBP(c.maxPrice)} is compared only with listings priced on a similar basis.`);
  if (c.category === "academic") out.push("Student accommodation is let, not sold, so only rental listings are shown.");
  return out;
}
