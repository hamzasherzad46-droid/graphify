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
      <form onSubmit={submit} className="border border-line-strong bg-paper p-3 md:p-5">
        <label htmlFor="nlq" className="sr-only">Describe the property you need</label>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:gap-5">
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
            placeholder="A three-bedroom house to buy in Bristol with a garden, under £950,000"
            className="field flex-1 resize-none !py-1 font-serif text-[1.0625rem] leading-snug placeholder:text-graphite/60 md:text-[1.1875rem]"
          />
          <button type="submit" className="btn btn-primary md:w-44" disabled={!draft.trim()}>Search</button>
        </div>
      </form>

      {!q && (
        <div className="mt-6">
          <p className="text-[0.875rem] body-muted">Or tap an example</p>
          <ul className="mt-2 border-t border-line">
            {EXAMPLES.map((ex) => (
              <li key={ex} className="border-b border-line">
                <Link href={`${pathname}?q=${encodeURIComponent(ex)}`} className="flex items-baseline justify-between gap-6 py-3 text-[0.9375rem] leading-snug hover:underline">
                  <span>{ex}</span>
                  <span aria-hidden className="text-concrete">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <HowItWorks />
        </div>
      )}

      {q && outcome && (
        <div className="mt-5 grid gap-5 lg:mt-8 lg:grid-cols-12 lg:gap-10">
          <aside className="lg:col-span-4">
            <div className="lg:sticky lg:top-24">
              <p className="label">What we understood</p>
              {understood.length ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {understood.map((c) => (
                    <li key={c.key}>
                      <button
                        type="button"
                        onClick={() => setRemoved((r) => new Set(r).add(c.key))}
                        className="group inline-flex min-h-9 items-center gap-2 border border-line-strong px-3 text-[0.8125rem] hover:border-graphite"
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
                <button type="button" onClick={() => setRemoved(new Set())} className="mt-3 min-h-9 text-[0.8125rem] underline decoration-line-strong underline-offset-4">
                  Restore removed requirements
                </button>
              )}
              <details className="mt-3 text-[0.8125rem]">
                <summary className="inline-flex min-h-9 cursor-pointer items-center underline decoration-line-strong underline-offset-4">How we read this</summary>
                <ul className="mt-1 space-y-1.5 text-[0.875rem] leading-snug body-muted">
                  {assumptions.map((x) => <li key={x}>{x}</li>)}
                  <li>Results come only from the recorded details of listings on this site. Sponsored listings are shown separately.</li>
                </ul>
              </details>
            </div>
          </aside>

          <div className="lg:col-span-8">
            <p className="figure text-[0.9375rem]" aria-live="polite">
              {outcome.matches.length === 0 && outcome.sponsored.length === 0
                ? "No suitable properties."
                : `${outcome.matches.length} ${outcome.matches.length === 1 ? "property matches" : "properties match"} your description${outcome.sponsored.length ? `, plus ${outcome.sponsored.length} sponsored` : ""}.`}
            </p>

            {outcome.matches.length === 0 && outcome.sponsored.length === 0 && (
              <div className="mt-3 border border-line p-5 md:p-8">
                <p className="display-m">Nothing on our books meets this brief.</p>
                <p className="mt-4 max-w-lg body-muted">We do not pad results with unsuitable properties. Remove a requirement to widen the search, or browse the full marketplace.</p>
                <Link href="/properties/" className="btn btn-secondary mt-6">Browse all properties</Link>
              </div>
            )}

            <ol className="mt-3 space-y-3 md:space-y-4">
              {outcome.matches.map((m, i) => <ResultRow key={m.property.id} m={m} rank={i + 1} />)}
            </ol>

            <p className="mt-3 text-[0.8125rem] text-concrete-dark">Demonstration listings, not available to buy or rent.</p>

            {outcome.sponsored.length > 0 && (
              <section aria-label="Sponsored listings" className="mt-8 border-t-2 border-graphite pt-4">
                <p className="eyebrow">Sponsored</p>
                <p className="mt-2 text-[0.8125rem] text-concrete-dark">Paid placements that also meet your description. They are not ranked with the results above.</p>
                <ul className="mt-3 space-y-3 md:space-y-4">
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
    <li className={`group relative border p-3 md:p-4 ${sponsored ? "border-line-strong bg-parchment" : "border-line"}`}>
      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3.5 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-x-5">
        <div className="photo-frame aspect-square md:row-span-2 md:aspect-[4/3]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.photos[0].src} alt={p.photos[0].alt} loading="lazy" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-col md:flex-row-reverse md:items-start md:justify-between md:gap-4">
            <div className="shrink-0 md:text-right">
              <p className="figure text-[1rem] font-medium">{formatPrice(p)}</p>
              <p className="figure hidden text-[0.8125rem] body-muted md:block">Meets {pct}% of your brief</p>
            </div>
            <h3 className="heading-s">
              {/* The whole card is the link. */}
              <Link href={`/properties/${p.slug}/`} className="after:absolute after:inset-0">
                {rank ? `${rank}. ` : ""}
                {p.title}
              </Link>
            </h3>
          </div>
          <p className="text-[0.875rem] leading-snug body-muted">{p.location.area}, {p.location.town}</p>
          <p className="figure text-[0.8125rem] leading-snug body-muted">{p.category !== "commercial" && `${p.type} · `}{specLine(p)}</p>
          <p className="figure mt-0.5 text-[0.8125rem] body-muted md:hidden">Meets {pct}% of your brief</p>
        </div>
        <div className="col-span-2 mt-3 text-[0.8125rem] leading-snug md:col-span-1 md:col-start-2 md:text-[0.875rem]">
          <ul aria-label="Why it matches" className="flex flex-wrap gap-x-4 gap-y-1">
            {m.reasons.map((r) => (
              <li key={r} className="flex gap-1.5"><span aria-hidden className="text-olive">✓</span>{r}</li>
            ))}
          </ul>
          <p className="mt-2 border-t border-line pt-2">
            <span className="font-medium">Compromises: </span>
            <span className="body-muted">{m.compromises.length ? m.compromises.join("; ") : "none against your brief"}</span>
          </p>
        </div>
      </div>
    </li>
  );
}

function HowItWorks() {
  return (
    <ul className="rail mt-8 md:grid-cols-3 md:gap-6">
      {[
        ["We read it", "Type, place, rooms, budget and features. You can remove any of them."],
        ["We search real listings", "Only what is on this site. Prices and details are never made up."],
        ["We explain", "What each result meets, where it falls short, and which are sponsored."],
      ].map(([t, d]) => (
        <li key={t} className="border border-line p-4 md:border-0 md:border-t md:border-line-strong md:px-0">
          <p className="heading-s">{t}</p>
          <p className="mt-1 text-[0.9375rem] leading-normal body-muted">{d}</p>
        </li>
      ))}
    </ul>
  );
}
