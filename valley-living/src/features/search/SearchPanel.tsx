"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { categories } from "@/data/categories";

const EXAMPLES = [
  "Four-bedroom family house with a garden, parking and good schools",
  "Student studio in Edinburgh, bills included, under £300 a week",
  "Two-bedroom flat near a station in London with a lift",
  "Warehouse of at least 15,000 sq ft near Manchester",
];

export function SearchPanel({ towns, defaultMode = "describe", compact = false }: { towns: string[]; defaultMode?: "describe" | "filter"; compact?: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"describe" | "filter">(defaultMode);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({ category: "", town: "", tenure: "", beds: "", max: "" });
  const id = useId();

  const submitDescribe = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    router.push(`/search/?q=${encodeURIComponent(q)}`);
  };

  const submitFilter = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && params.set(k, v));
    router.push(`/properties/${params.size ? `?${params}` : ""}`);
  };

  const set = (k: keyof typeof filters) => (e: React.ChangeEvent<HTMLSelectElement>) => setFilters((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="bg-paper text-graphite">
      <div role="tablist" aria-label="Search mode" className="flex gap-8 border-b border-line px-6 md:px-8">
        {(
          [
            ["describe", "Describe what you need"],
            ["filter", "Search by filters"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            role="tab"
            type="button"
            id={`${id}-${m}-tab`}
            aria-selected={mode === m}
            aria-controls={`${id}-${m}`}
            onClick={() => setMode(m)}
            className={`relative -mb-px py-4 text-[0.875rem] transition-colors ${mode === m ? "text-graphite" : "text-graphite/55 hover:text-graphite"}`}
          >
            {label}
            <span className={`absolute inset-x-0 bottom-0 h-px bg-graphite transition-transform duration-300 ${mode === m ? "scale-x-100" : "scale-x-0"}`} />
          </button>
        ))}
      </div>

      {mode === "describe" ? (
        <form id={`${id}-describe`} role="tabpanel" aria-labelledby={`${id}-describe-tab`} onSubmit={submitDescribe} className="p-6 md:p-8">
          <label htmlFor={`${id}-q`} className="label">In your own words</label>
          <div className="mt-2 flex flex-col gap-4 md:flex-row md:items-end">
            <textarea
              id={`${id}-q`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              rows={compact ? 1 : 2}
              placeholder="We are a family of four looking for a four-bedroom house with three bathrooms, a garden, parking and good schools nearby."
              className="field min-h-[3.25rem] flex-1 resize-none font-serif text-[1.125rem] leading-snug placeholder:text-graphite/40 md:text-[1.25rem]"
            />
            <button type="submit" className="btn btn-primary md:w-44" disabled={!query.trim()}>
              Search
            </button>
          </div>
          {!compact && (
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.8125rem]">
              <span className="text-concrete-dark">Try:</span>
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" onClick={() => setQuery(ex)} className="text-left text-graphite/75 underline decoration-line-strong underline-offset-4 hover:text-graphite hover:decoration-graphite">
                  {ex}
                </button>
              ))}
            </div>
          )}
        </form>
      ) : (
        <form id={`${id}-filter`} role="tabpanel" aria-labelledby={`${id}-filter-tab`} onSubmit={submitFilter} className="grid gap-x-6 gap-y-5 p-6 sm:grid-cols-2 md:p-8 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto] lg:items-end">
          <Select label="Category" value={filters.category} onChange={set("category")}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select label="Location" value={filters.town} onChange={set("town")}>
            <option value="">Anywhere in the UK</option>
            {towns.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
          <Select label="Buy or rent" value={filters.tenure} onChange={set("tenure")}>
            <option value="">Buy or rent</option>
            <option value="sale">Buy</option>
            <option value="rent">Rent</option>
          </Select>
          <Select label="Bedrooms" value={filters.beds} onChange={set("beds")}>
            <option value="">Any</option>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}+</option>)}
          </Select>
          <Select label="Maximum price" value={filters.max} onChange={set("max")}>
            <option value="">No maximum</option>
            <optgroup label="To buy">
              {[500000, 750000, 1000000, 1500000, 2000000].map((n) => <option key={n} value={n}>£{n.toLocaleString("en-GB")}</option>)}
            </optgroup>
          </Select>
          <button type="submit" className="btn btn-primary sm:col-span-2 lg:col-span-1">Show properties</button>
        </form>
      )}
    </div>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void; children: React.ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <select id={id} value={value} onChange={onChange} className="field mt-1 text-[0.9375rem]">
        {children}
      </select>
    </div>
  );
}
