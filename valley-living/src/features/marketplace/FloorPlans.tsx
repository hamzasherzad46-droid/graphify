"use client";

import { useState } from "react";
import type { FloorPlan } from "./types";
import { FloorPlanSvg } from "@/features/viewer3d/FloorPlanSvg";

export function FloorPlans({ plans }: { plans: FloorPlan[] }) {
  const [i, setI] = useState(0);
  const plan = plans[i];
  const total = plan.rooms.filter((r) => r.kind !== "garden").reduce((s, r) => s + r.w * r.h, 0);
  return (
    <div className="grid gap-10 lg:grid-cols-12">
      <div className="bg-paper p-4 md:p-8 lg:col-span-8">
        <FloorPlanSvg plan={plan} className="mx-auto max-h-[620px] w-full" />
      </div>
      <div className="lg:col-span-4">
        {plans.length > 1 && (
          <div className="mb-8 flex" role="tablist" aria-label="Floors">
            {plans.map((p, idx) => (
              <button key={p.label} role="tab" aria-selected={idx === i} onClick={() => setI(idx)} className={`-ml-px border px-4 py-2 text-[0.8125rem] first:ml-0 ${idx === i ? "relative z-10 border-graphite bg-graphite text-paper" : "border-line-strong hover:border-graphite"}`}>
                {p.label}
              </button>
            ))}
          </div>
        )}
        <p className="label">{plan.label}</p>
        <ul className="mt-3 border-t border-line text-[0.9375rem]">
          {plan.rooms.map((r) => (
            <li key={r.id} className="flex justify-between gap-4 border-b border-line py-2.5">
              <span>{r.name}</span>
              <span className="figure text-concrete-dark">{r.w.toFixed(1)} × {r.h.toFixed(1)} m</span>
            </li>
          ))}
        </ul>
        <p className="figure mt-4 text-[0.8125rem] text-concrete-dark">Approximate internal area on this floor: {total.toFixed(0)} m². Measurements are for guidance only.</p>
      </div>
    </div>
  );
}
