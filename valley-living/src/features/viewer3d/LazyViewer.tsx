"use client";

import dynamic from "next/dynamic";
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
export function LazyViewer({ title, plans, variant = "compact", autoload = false, poster }: { title: string; plans: FloorPlan[]; variant?: "full" | "compact"; autoload?: boolean; poster?: string }) {
  const [on, setOn] = useState(autoload);
  if (on) return <Viewer title={title} plans={plans} variant={variant} />;
  return (
    <div className="relative grid border border-line bg-paper md:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="relative flex items-center justify-center bg-parchment p-6 md:p-10">
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" className="max-h-[440px] w-full object-contain" />
        ) : (
          <FloorPlanSvg plan={plans[0]} className="max-h-[440px] w-full" />
        )}
      </div>
      <div className="flex flex-col justify-between gap-8 border-t border-line p-6 md:border-l md:border-t-0">
        <div>
          <p className="eyebrow text-concrete-dark">{plans[0].label}</p>
          <p className="heading-s mt-2">{title}</p>
          <ul className="mt-5 space-y-2 text-[0.875rem] body-muted">
            <li>Orbit, zoom and stand in each room</li>
            <li>Move, add and remove furniture</li>
            <li>Change styles, fabrics and timbers</li>
            <li>Compare layouts and floor finishes</li>
          </ul>
        </div>
        <button type="button" className="btn btn-primary w-full" onClick={() => setOn(true)}>
          Open the 3D model
        </button>
      </div>
    </div>
  );
}
