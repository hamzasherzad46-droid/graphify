"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import type { FloorPlan } from "@/features/marketplace/types";

const Viewer = dynamic(() => import("./Viewer"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[60svh] min-h-[380px] items-center justify-center border border-line bg-parchment">
      <p className="eyebrow text-concrete-dark">Loading viewer…</p>
    </div>
  ),
});

interface Model {
  slug: string;
  title: string;
  place: string;
  type: string;
  plans: FloorPlan[];
}

export function ExperienceChooser({ models }: { models: Model[] }) {
  const [slug, setSlug] = useState(models.find((m) => m.slug === "clerkenwell-close-london")?.slug ?? models[0].slug);
  const model = models.find((m) => m.slug === slug)!;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-4 md:mb-4">
        <label className="block min-w-0 flex-1 md:max-w-md">
          <span className="sr-only">Property</span>
          <select value={slug} onChange={(e) => setSlug(e.target.value)} className="field !py-2 text-[1rem]">
            {models.map((m) => (
              <option key={m.slug} value={m.slug}>{m.title}, {m.place} ({m.type})</option>
            ))}
          </select>
        </label>
        <Link href={`/properties/${slug}/`} className="link-rule shrink-0 text-[0.875rem]">View listing →</Link>
      </div>
      <Viewer key={slug} title={`${model.title}, ${model.place}`} plans={model.plans} variant="full" />
    </div>
  );
}
