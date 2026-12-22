"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef } from "react";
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
  const sheetRef = useRef<HTMLDialogElement>(null);
  const count = `${filtered.length} ${filtered.length === 1 ? "property" : "properties"}`;
  const clear = () => router.replace(`${pathname}${f.category ? `?category=${f.category}` : ""}`, { scroll: false });

  const fields = (
    <>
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
      <Filter label="Max. price to buy" value={f.max ? String(f.max) : ""} onChange={(v) => setParam("max", v)}>
        <option value="">No maximum</option>
        {[500000, 750000, 1000000, 1500000, 2000000].map((n) => <option key={n} value={n}>£{n.toLocaleString("en-GB")}</option>)}
      </Filter>
      <Filter label="Sort" value={f.sort} onChange={(v) => setParam("sort", v === "recommended" ? "" : v)}>
        <option value="recommended">Recommended</option>
        <option value="price-asc">Price, low to high</option>
        <option value="price-desc">Price, high to low</option>
        <option value="size-desc">Largest first</option>
      </Filter>
    </>
  );
  const only3d = (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[0.875rem] lg:min-h-0">
      <input type="checkbox" checked={f.has3d} onChange={(e) => setParam("3d", e.target.checked ? "1" : "")} className="h-4 w-4 accent-olive" />
      With a 3D model
    </label>
  );

  return (
    <div>
      {/* Categories and filters stay within reach while the listings scroll. */}
      <div className="bleed sticky top-(--header) z-30 border-b border-line bg-paper">
        <div className="flex items-center justify-between gap-6">
          <nav aria-label="Categories" className="no-scrollbar -mx-5 min-w-0 flex-1 overflow-x-auto px-5 lg:mx-0 lg:px-0">
            <ul className="flex gap-6 text-[0.9375rem] md:gap-8">
              {[{ id: "", name: "All" }, ...categories].map((c) => {
                const on = f.category === c.id;
                return (
                  <li key={c.id || "all"}>
                    <button type="button" onClick={() => setParam("category", c.id)} aria-current={on ? "page" : undefined} className={`min-h-12 whitespace-nowrap border-b-2 transition-colors focus-visible:outline-offset-[-3px] ${on ? "border-graphite text-graphite" : "border-transparent text-graphite/65 hover:text-graphite"}`}>
                      {c.name}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          <p className="figure hidden shrink-0 text-[0.875rem] text-concrete-dark lg:block">{count}</p>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-line py-1.5 lg:hidden">
          <p className="figure text-[0.875rem] body-muted" aria-live="polite">{count}</p>
          <div className="flex items-center gap-4 text-[0.875rem]">
            {active > 0 && <button type="button" onClick={clear} className="min-h-10 underline decoration-line-strong underline-offset-4">Clear</button>}
            <button type="button" onClick={() => sheetRef.current?.showModal()} aria-haspopup="dialog" className={`min-h-10 border px-4 font-medium ${active ? "border-graphite bg-graphite text-paper" : "border-line-strong"}`}>
              Filters{active > 0 && ` (${active})`}
            </button>
          </div>
        </div>
      </div>

      <form aria-label="Filters" onSubmit={(e) => e.preventDefault()} className="hidden items-end gap-x-6 border-b border-line py-4 lg:grid lg:grid-cols-[repeat(6,minmax(0,1fr))_auto]">
        {fields}
        <div className="pb-2">
          {only3d}
          {active > 0 && <button type="button" className="mt-1 text-[0.8125rem] underline decoration-line-strong underline-offset-4 hover:decoration-graphite" onClick={clear}>Clear filters</button>}
        </div>
      </form>

      {/* Filters on phones: a sheet from the bottom, updating the list behind it as you choose. */}
      <dialog
        ref={sheetRef}
        aria-label="Filters"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="sheet mb-0 mt-auto w-full max-w-none bg-paper p-0 text-graphite backdrop:bg-graphite/50 lg:hidden"
      >
        <form method="dialog" className="container-site pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
          <p className="heading-s">Filters</p>
          <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-4">{fields}</div>
          <div className="mt-3">{only3d}</div>
          <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <button type="button" onClick={clear} disabled={!active} className="btn btn-secondary">Clear</button>
            <button type="submit" className="btn btn-primary">Show {count}</button>
          </div>
        </form>
      </dialog>

      {filtered.length === 0 ? (
        <div className="py-14 text-center">
          <p className="display-m">No properties match these filters.</p>
          <p className="mx-auto mt-4 max-w-md body-muted">Try removing a filter, or describe what you need and we will explain the nearest matches.</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/search/" className="btn btn-primary">Describe what you need</Link>
          </div>
        </div>
      ) : (
        <>
          {sponsored.length > 0 && (
            <section aria-label="Sponsored listings" className="mt-4 border border-line bg-parchment p-3 md:mt-6 md:p-4">
              <p className="text-[0.8125rem] body-muted">Sponsored: paid placement by the marketing agent</p>
              <div className="mt-2.5 grid gap-2.5 md:grid-cols-2 md:gap-4">
                {sponsored.map((p) => <PropertyCard key={p.id} property={p} layout="row" />)}
              </div>
            </section>
          )}
          <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 md:mt-8 md:grid-cols-3 md:gap-x-6 md:gap-y-9 xl:grid-cols-4">
            {organic.map((p, i) => <PropertyCard key={p.id} property={p} priority={i < 4} />)}
          </div>
        </>
      )}
      <DemoNotice className="mt-8" />
    </div>
  );
}

function Filter({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="field !py-2 text-[1rem] lg:text-[0.9375rem]">
        {children}
      </select>
    </label>
  );
}
