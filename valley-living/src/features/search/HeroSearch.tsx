"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { QUICK } from "./examples";

export function HeroSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/search/?q=${encodeURIComponent(q)}` : "/search/");
  };

  return (
    <div>
      <form onSubmit={submit} role="search" className="flex bg-paper text-graphite">
        <label htmlFor="hero-q" className="sr-only">Describe the property you need</label>
        <input
          id="hero-q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="3-bed house in Bristol"
          className="h-14 min-w-0 flex-1 bg-transparent px-4 text-[1rem] outline-none placeholder:text-graphite/60 focus-visible:shadow-[inset_0_-2px_0_var(--color-graphite)]"
        />
        <button type="submit" className="m-1.5 bg-olive px-5 text-[0.875rem] font-medium text-paper transition-colors hover:bg-graphite focus-visible:outline-graphite">Search</button>
      </form>
      <ul className="no-scrollbar -mx-[clamp(1.25rem,4vw,3.5rem)] mt-3 flex gap-2 overflow-x-auto px-[clamp(1.25rem,4vw,3.5rem)] text-[0.8125rem] lg:mx-0 lg:flex-wrap lg:px-0">
        {QUICK.map(([label, brief]) => (
          <li key={label} className="shrink-0">
            <Link href={`/search/?q=${encodeURIComponent(brief)}`} title={brief} className="flex min-h-10 items-center border border-line-inverse px-3 text-paper/90 transition-colors hover:border-paper">{label}</Link>
          </li>
        ))}
        <li className="shrink-0">
          <Link href="/properties/" className="flex min-h-10 items-center px-1 text-paper/90 underline decoration-paper/40 underline-offset-4 hover:decoration-paper">Use filters</Link>
        </li>
      </ul>
    </div>
  );
}
