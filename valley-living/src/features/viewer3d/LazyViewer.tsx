"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import type { FloorPlan } from "@/features/marketplace/types";
import { FloorPlanSvg } from "./FloorPlanSvg";

const Viewer = dynamic(() => import("./Viewer"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[440px] items-center justify-center border border-line bg-parchment md:h-[520px]">
      <p className="eyebrow text-concrete-dark">Loading viewer…</p>
    </div>
  ),
});

/**
 * Shows the floor plan first and loads Three.js only when the visitor asks for the model,
 * so pages stay fast.
 */
export function LazyViewer({ title, plans, variant = "compact", moreHref }: { title: string; plans: FloorPlan[]; variant?: "full" | "compact"; moreHref?: string }) {
  const [on, setOn] = useState(false);
  if (on) return <Viewer title={title} plans={plans} variant={variant} />;
  return (
    <div className="relative grid border border-line bg-paper md:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex items-center justify-center bg-[#ecebe5] p-3 md:p-8">
        <FloorPlanSvg plan={plans[0]} className="max-h-[15rem] w-full md:max-h-[22rem]" />
      </div>
      <div className="flex flex-col justify-between gap-4 border-t border-line p-4 md:border-l md:border-t-0 md:p-6">
        <div>
          <p className="heading-s">{title}</p>
          <p className="mt-1.5 text-[0.9375rem] leading-normal body-muted">Stand in any room, move the furniture and change the finishes.</p>
        </div>
        <div className="grid gap-2">
          <button type="button" className="btn btn-primary w-full" onClick={() => setOn(true)}>Open the 3D model</button>
          {moreHref && <Link href={moreHref} className="flex min-h-10 items-center justify-center text-[0.875rem] underline decoration-line-strong underline-offset-4 hover:decoration-graphite">More 3D models</Link>}
        </div>
      </div>
    </div>
  );
}
