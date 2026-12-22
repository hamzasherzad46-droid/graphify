"use client";

import { useState } from "react";
import type { FloorPlan } from "./types";
import { FloorPlanSvg } from "@/features/viewer3d/FloorPlanSvg";

export function FloorPlans({ plans }: { plans: FloorPlan[] }) {
  const [i, setI] = useState(0);
  const plan = plans[i];
  const total = plan.rooms.filter((r) => r.kind !== "garden").reduce((s, r) => s + r.w * r.h, 0);
  return (
    <div className="grid gap-4 lg:grid-cols-12 lg:gap-8">
      <div className="bg-[#ecebe5] p-3 md:p-6 lg:col-span-8">
        <FloorPlanSvg plan={plan} className="mx-auto max-h-[56vh] w-full" />
      </div>
      <div className="lg:col-span-4">
        {plans.length > 1 && (
          <div className="mb-4 flex" role="tablist" aria-label="Floors">
            {plans.map((p, idx) => (
              <button key={p.label} role="tab" aria-selected={idx === i} onClick={() => setI(idx)} className={`-ml-px min-h-10 border px-4 text-[0.8125rem] first:ml-0 ${idx === i ? "relative z-10 border-graphite bg-graphite text-paper" : "border-line-strong hover:border-graphite"}`}>
                {p.label}
              </button>
            ))}
          </div>
        )}
        <p className="label">{plan.label}</p>
        <ul className="mt-2 grid grid-cols-2 gap-x-5 border-t border-line text-[0.875rem] lg:grid-cols-1">
          {plan.rooms.map((r) => (
            <li key={r.id} className="flex flex-col justify-between border-b border-line py-1.5 leading-snug lg:flex-row lg:gap-4 lg:py-2">
              <span>{r.name}</span>
              <span className="figure text-concrete-dark">{r.w.toFixed(1)} × {r.h.toFixed(1)} m</span>
            </li>
          ))}
        </ul>
        <p className="figure mt-3 text-[0.8125rem] text-concrete-dark">Approximate internal area on this floor: {total.toFixed(0)} m². Measurements are for guidance only.</p>
      </div>
    </div>
  );
}
