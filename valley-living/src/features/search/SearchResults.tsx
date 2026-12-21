"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { Property } from "@/features/marketplace/types";
import { categoryById } from "@/data/categories";
import { formatGBP, formatPrice, specLine } from "@/lib/format";
import { interpret, type Criteria, type CriteriaKey } from "./interpret";
import { assumptionsFor, search, type MatchResult } from "./match";

const EXAMPLES = [
  "We are a family of four looking for a four-bedroom house with three bathrooms, a garden, parking and good schools nearby.",
  "Postgraduate studio in Edinburgh near the university, bills included, up to £300 a week",
  "Two-bedroom flat to buy in London near a station, under £1.2m",
  "Office for 40 people in Leeds with parking",
  "Penthouse with a roof terrace and concierge",
];

function chips(c: Criteria): { key: CriteriaKey; label: string }[] {
  const out: { key: CriteriaKey; label: string }[] = [];
  if (c.category) out.push({ key: "category", label: categoryById(c.category)!.name });
  if (c.types?.length) out.push({ key: "types", label: c.types.join(" or ") });
  if (c.tenure) out.push({ key: "tenure", label: c.tenure === "sale" ? "To buy" : "To rent" });
  if (c.towns?.length) out.push({ key: "towns", label: c.towns.join(", ") });
  if (c.minBedrooms) out.push({ key: "minBedrooms", label: `${c.minBedrooms}+ bedrooms` });
  if (c.minBathrooms) out.push({ key: "minBathrooms", label: `${c.minBathrooms}+ bathrooms` });
  if (c.maxPrice) out.push({ key: "maxPrice", label: `Up to ${formatGBP(c.maxPrice)}${c.budgetBasis === "pppw" ? " a week" : c.budgetBasis === "pcm" ? " a month" : c.budgetBasis === "per-annum" ? " a year" : ""}` });
  if (c.minAreaSqFt) out.push({ key: "minAreaSqFt", label: `${c.minAreaSqFt.toLocaleString("en-GB")}+ sq ft` });
  const flags: [CriteriaKey, string][] = [
    ["garden", "Garden"], ["parking", "Parking"], ["garage", "Garage"], ["outdoorSpace", "Outdoor space"], ["petsAllowed", "Pets"],
    ["furnished", "Furnished"], ["billsIncluded", "Bills included"], ["lift", "Lift"], ["concierge", "Concierge"],
    ["goodSchools", "Good schools nearby"], ["nearStation", "Near a station"], ["nearUniversity", "Near the university"], ["has3D", "3D model"],
  ];
  for (const [k, l] of flags) if (c[k]) out.push({ key: k, label: l });
  return out;
}

export function SearchResults({ listings, towns }: { listings: Property[]; towns: string[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = params.get("q") ?? "";
  const [draft, setDraft] = useState(q);
  const [removed, setRemoved] = useState<Set<CriteriaKey>>(new Set());

  const [lastQ, setLastQ] = useState(q);
  if (lastQ !== q) {
    setLastQ(q);
    setDraft(q);
    setRemoved(new Set());
  }

  const criteria = useMemo(() => {
    const c = interpret(q, towns);
    for (const k of removed) delete c[k];
    if (removed.has("minBedrooms")) delete c.householdSize;
    return c;
  }, [q, towns, removed]);

  const outcome = useMemo(() => (q ? search(criteria, listings) : null), [q, criteria, listings]);
  const assumptions = useMemo(() => (q ? assumptionsFor(criteria, q) : []), [q, criteria]);
  const understood = chips(criteria);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.trim()) router.push(`${pathname}?q=${encodeURIComponent(draft.trim())}`);
  };

  return (
    <div>
      <form onSubmit={submit} className="border border-line-strong bg-paper p-6 md:p-8">
        <label htmlFor="nlq" className="label">Describe the property you need</label>
        <div className="mt-2 flex flex-col gap-4 md:flex-row md:items-end">
          <textarea
            id="nlq"
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="For example: a three-bedroom house to buy in Bristol with a garden, under £950,000"
            className="field flex-1 resize-none font-serif text-[1.125rem] leading-snug placeholder:text-graphite/40 md:text-[1.25rem]"
          />
          <button type="submit" className="btn btn-primary md:w-44" disabled={!draft.trim()}>Search</button>
        </div>
      </form>

      {!q && (
        <div className="mt-12">
          <p className="label">Examples</p>
          <ul className="mt-4 border-t border-line">
            {EXAMPLES.map((ex) => (
              <li key={ex} className="border-b border-line">
                <Link href={`${pathname}?q=${encodeURIComponent(ex)}`} className="flex items-baseline justify-between gap-6 py-4 font-serif text-[1.0625rem] hover:text-olive">
                  <span>“{ex}”</span>
                  <span aria-hidden className="text-concrete">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <HowItWorks />
        </div>
      )}

      {q && outcome && (
        <div className="mt-12 grid gap-12 lg:grid-cols-12">
          <aside className="lg:col-span-4">
            <div className="lg:sticky lg:top-24">
              <p className="label">What we understood</p>
              {understood.length ? (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {understood.map((c) => (
                    <li key={c.key}>
                      <button
                        type="button"
                        onClick={() => setRemoved((r) => new Set(r).add(c.key))}
                        className="group inline-flex items-center gap-2 border border-line-strong px-3 py-1.5 text-[0.8125rem] hover:border-graphite"
                        aria-label={`Remove requirement: ${c.label}`}
                      >
                        {c.label}
                        <span aria-hidden className="text-concrete group-hover:text-graphite">×</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-[0.9375rem] body-muted">No specific requirements were recognised, so all listings are shown. Try mentioning a type of property, a town, rooms or a budget.</p>
              )}
              {removed.size > 0 && (
                <button type="button" onClick={() => setRemoved(new Set())} className="mt-4 text-[0.8125rem] underline decoration-line-strong underline-offset-4">
                  Restore removed requirements
                </button>
              )}
              {assumptions.length > 0 && (
                <div className="mt-8 border-t border-line pt-5">
                  <p className="label">Assumptions</p>
                  <ul className="mt-3 space-y-2 text-[0.875rem] body-muted">
                    {assumptions.map((a) => <li key={a}>{a}</li>)}
                  </ul>
                </div>
              )}
              <p className="mt-8 border-t border-line pt-5 text-[0.8125rem] text-concrete-dark">
                Results come only from the listings on this site. Nothing is inferred about a property beyond its recorded details, and sponsored listings are shown separately.
              </p>
            </div>
          </aside>

          <div className="lg:col-span-8">
            <p className="figure text-[0.9375rem]" aria-live="polite">
              {outcome.matches.length === 0 && outcome.sponsored.length === 0
                ? "No suitable properties."
                : `${outcome.matches.length} ${outcome.matches.length === 1 ? "property matches" : "properties match"} your description${outcome.sponsored.length ? `, plus ${outcome.sponsored.length} sponsored` : ""}.`}
            </p>

            {outcome.matches.length === 0 && outcome.sponsored.length === 0 && (
              <div className="mt-6 border border-line p-8">
                <p className="display-m">Nothing on our books meets this brief.</p>
                <p className="mt-4 max-w-lg body-muted">We do not pad results with unsuitable properties. Remove a requirement on the left to widen the search, or browse the full marketplace.</p>
                <Link href="/properties/" className="btn btn-secondary mt-6">Browse all properties</Link>
              </div>
            )}

            <ol className="mt-6 space-y-6">
              {outcome.matches.map((m, i) => <ResultRow key={m.property.id} m={m} rank={i + 1} />)}
            </ol>

            {outcome.sponsored.length > 0 && (
              <section aria-label="Sponsored listings" className="mt-14 border-t-2 border-graphite pt-6">
                <p className="eyebrow">Sponsored</p>
                <p className="mt-2 text-[0.8125rem] text-concrete-dark">Paid placements that also meet your description. They are not ranked with the results above.</p>
                <ul className="mt-6 space-y-6">
                  {outcome.sponsored.map((m) => <ResultRow key={m.property.id} m={m} sponsored />)}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ResultRow({ m, rank, sponsored = false }: { m: MatchResult; rank?: number; sponsored?: boolean }) {
  const p = m.property;
  const pct = Math.round(m.score * 100);
  return (
    <li className={`grid gap-6 border p-5 md:grid-cols-[14rem_minmax(0,1fr)] md:p-6 ${sponsored ? "border-line-strong bg-parchment/60" : "border-line"}`}>
      <Link href={`/properties/${p.slug}/`} className="group block">
        <div className="photo-frame aspect-[4/3]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.photos[0].src} alt={p.photos[0].alt} loading="lazy" />
        </div>
      </Link>
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow text-concrete-dark">
              {rank ? `${rank}. ` : ""}
              {p.type}
              {sponsored && " · Sponsored"}
            </p>
            <h3 className="heading-s mt-1.5">
              <Link href={`/properties/${p.slug}/`} className="hover:underline">{p.title}</Link>
            </h3>
            <p className="text-[0.875rem] body-muted">{p.location.area}, {p.location.town} · {specLine(p)}</p>
          </div>
          <div className="text-right">
            <p className="figure text-[0.9375rem] font-medium">{formatPrice(p)}</p>
            <p className="figure mt-1 text-[0.75rem] text-concrete-dark">Meets {pct}% of your brief</p>
          </div>
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <p className="label">Why it matches</p>
            <ul className="mt-2 space-y-1 text-[0.875rem]">
              {m.reasons.map((r) => (
                <li key={r} className="flex gap-2"><span aria-hidden className="text-olive">✓</span>{r}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="label">Compromises</p>
            {m.compromises.length ? (
              <ul className="mt-2 space-y-1 text-[0.875rem]">
                {m.compromises.map((r) => (
                  <li key={r} className="flex gap-2"><span aria-hidden className="text-concrete-dark">–</span>{r}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[0.875rem] body-muted">None against your brief.</p>
            )}
          </div>
        </div>
        <p className="mt-4 text-[0.75rem] text-concrete-dark">Demonstration listing.</p>
      </div>
    </li>
  );
}

function HowItWorks() {
  return (
    <div className="mt-16 grid gap-px border-y border-line bg-line md:grid-cols-3">
      {[
        ["Interpret", "Your description is read into specific requirements: type, location, rooms, budget and features. You can see and remove each one."],
        ["Search", "Only the listings on this site are searched, using their recorded details. Availability, prices and specifications are never generated."],
        ["Explain", "Each result shows what it meets and where it falls short. Sponsored listings appear separately and are always labelled."],
      ].map(([t, d], i) => (
        <div key={t} className="bg-paper p-6 md:p-8">
          <p className="figure eyebrow text-concrete-dark">0{i + 1}</p>
          <p className="heading-s mt-4">{t}</p>
          <p className="mt-3 text-[0.9375rem] body-muted">{d}</p>
        </div>
      ))}
    </div>
  );
}
