"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { categories } from "@/data/categories";
import { DemoNotice } from "@/components/Section";
import { PropertyCard } from "./PropertyCard";
import type { CategoryId, Property } from "./types";

type Sort = "recommended" | "price-asc" | "price-desc" | "size-desc";

export function Marketplace({ listings, towns }: { listings: Property[]; towns: string[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const f = {
    category: (params.get("category") ?? "") as CategoryId | "",
    town: params.get("town") ?? "",
    tenure: params.get("tenure") ?? "",
    beds: Number(params.get("beds") ?? 0),
    max: Number(params.get("max") ?? 0),
    type: params.get("type") ?? "",
    has3d: params.get("3d") === "1",
    sort: (params.get("sort") ?? "recommended") as Sort,
  };

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "category") next.delete("type");
    const qs = next.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  };

  const typesInScope = useMemo(
    () => [...new Set(listings.filter((p) => !f.category || p.category === f.category).map((p) => p.type))],
    [listings, f.category],
  );

  const filtered = useMemo(() => {
    let r = listings.filter((p) => {
      if (f.category && p.category !== f.category) return false;
      if (f.town && p.location.town !== f.town) return false;
      if (f.tenure && p.tenure !== f.tenure) return false;
      if (f.beds && p.category !== "commercial" && p.bedrooms < f.beds) return false;
      if (f.beds && p.category === "commercial") return false;
      if (f.max && (p.priceBasis === "guide" || p.priceBasis === "offers-over") && p.price > f.max) return false;
      if (f.max && !(p.priceBasis === "guide" || p.priceBasis === "offers-over")) return false;
      if (f.type && p.type !== f.type) return false;
      if (f.has3d && !p.has3D) return false;
      return true;
    });
    const sorters: Record<Sort, (a: Property, b: Property) => number> = {
      recommended: (a, b) => Number(b.has3D) - Number(a.has3D) || a.id.localeCompare(b.id),
      "price-asc": (a, b) => a.price - b.price,
      "price-desc": (a, b) => b.price - a.price,
      "size-desc": (a, b) => b.areaSqFt - a.areaSqFt,
    };
    r = [...r].sort(sorters[f.sort]);
    return r;
  }, [listings, f.category, f.town, f.tenure, f.beds, f.max, f.type, f.has3d, f.sort]);

  const organic = filtered.filter((p) => !p.sponsored);
  const sponsored = filtered.filter((p) => p.sponsored);
  const active = [f.town, f.tenure, f.beds, f.max, f.type, f.has3d].filter(Boolean).length;
  const cat = categories.find((c) => c.id === f.category);

  return (
    <div>
      {/* Category tabs */}
      <nav aria-label="Categories" className="border-b border-line">
        <ul className="-mb-px flex gap-8 overflow-x-auto text-[0.9375rem]">
          {[{ id: "", name: "All properties" }, ...categories].map((c) => {
            const on = f.category === c.id;
            return (
              <li key={c.id || "all"}>
                <button type="button" onClick={() => setParam("category", c.id)} aria-current={on ? "page" : undefined} className={`whitespace-nowrap border-b py-4 transition-colors ${on ? "border-graphite text-graphite" : "border-transparent text-graphite/60 hover:text-graphite"}`}>
                  {c.name}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {cat && (
        <div className="grid gap-4 border-b border-line py-8 md:grid-cols-12">
          <p className="display-m md:col-span-5">{cat.name}</p>
          <p className="lede md:col-span-7">{cat.strapline} Includes {cat.types.slice(1).join(", ").toLowerCase()}.</p>
        </div>
      )}

      {/* Filters */}
      <form aria-label="Filters" onSubmit={(e) => e.preventDefault()} className="grid gap-x-6 gap-y-5 border-b border-line py-6 sm:grid-cols-2 lg:grid-cols-6">
        <Filter label="Location" value={f.town} onChange={(v) => setParam("town", v)}>
          <option value="">Anywhere</option>
          {towns.map((t) => <option key={t}>{t}</option>)}
        </Filter>
        <Filter label="Type" value={f.type} onChange={(v) => setParam("type", v)}>
          <option value="">All types</option>
          {typesInScope.map((t) => <option key={t}>{t}</option>)}
        </Filter>
        <Filter label="Buy or rent" value={f.tenure} onChange={(v) => setParam("tenure", v)}>
          <option value="">Either</option>
          <option value="sale">Buy</option>
          <option value="rent">Rent</option>
        </Filter>
        <Filter label="Bedrooms" value={f.beds ? String(f.beds) : ""} onChange={(v) => setParam("beds", v)}>
          <option value="">Any</option>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}+</option>)}
        </Filter>
        <Filter label="Max. purchase price" value={f.max ? String(f.max) : ""} onChange={(v) => setParam("max", v)}>
          <option value="">No maximum</option>
          {[500000, 750000, 1000000, 1500000, 2000000].map((n) => <option key={n} value={n}>£{n.toLocaleString("en-GB")}</option>)}
        </Filter>
        <Filter label="Sort" value={f.sort} onChange={(v) => setParam("sort", v === "recommended" ? "" : v)}>
          <option value="recommended">Recommended</option>
          <option value="price-asc">Price, low to high</option>
          <option value="price-desc">Price, high to low</option>
          <option value="size-desc">Largest first</option>
        </Filter>
        <div className="flex flex-wrap items-center justify-between gap-4 sm:col-span-2 lg:col-span-6">
          <label className="flex cursor-pointer items-center gap-2 text-[0.875rem]">
            <input type="checkbox" checked={f.has3d} onChange={(e) => setParam("3d", e.target.checked ? "1" : "")} className="accent-olive" />
            Only properties with a 3D model
          </label>
          <div className="flex items-center gap-6 text-[0.875rem]">
            <p className="figure text-concrete-dark" aria-live="polite">{filtered.length} {filtered.length === 1 ? "property" : "properties"}</p>
            {active > 0 && (
              <button type="button" className="underline decoration-line-strong underline-offset-4 hover:decoration-graphite" onClick={() => router.replace(`${pathname}${f.category ? `?category=${f.category}` : ""}`, { scroll: false })}>
                Clear filters
              </button>
            )}
          </div>
        </div>
      </form>

      {f.max > 0 && <p className="mt-4 text-[0.8125rem] text-concrete-dark">A maximum purchase price shows properties for sale only.</p>}

      {filtered.length === 0 ? (
        <div className="py-24 text-center">
          <p className="display-m">No properties match these filters.</p>
          <p className="mx-auto mt-4 max-w-md body-muted">We would rather show nothing than something unsuitable. Try removing a filter, or describe what you need and we will explain the nearest matches.</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/search/" className="btn btn-primary">Describe what you need</Link>
          </div>
        </div>
      ) : (
        <>
          {sponsored.length > 0 && (
            <section aria-label="Sponsored listings" className="mt-10 border border-line bg-parchment/50 p-6 md:p-8">
              <p className="eyebrow text-concrete-dark">Sponsored · paid placement by the marketing agent</p>
              <div className="mt-6 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
                {sponsored.map((p) => <PropertyCard key={p.id} property={p} />)}
              </div>
            </section>
          )}
          <div className="mt-12 grid gap-x-8 gap-y-14 md:grid-cols-2 lg:grid-cols-3">
            {organic.map((p, i) => <PropertyCard key={p.id} property={p} priority={i < 3} />)}
          </div>
        </>
      )}
      <DemoNotice className="mt-14" />
    </div>
  );
}

function Filter({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="field mt-1 text-[0.9375rem]">
        {children}
      </select>
    </label>
  );
}
