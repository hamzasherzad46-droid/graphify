"use client";

import { useId, useMemo, useState } from "react";
import { Drawing } from "./Drawing";
import { STUDIO_OPTIONS, toggleOption, type StudioOptionId, type StudioView } from "./options";

const VIEWS: { id: StudioView; label: string; suffix: string }[] = [
  { id: "front", label: "Front", suffix: " elevation" },
  { id: "rear", label: "Rear", suffix: " elevation" },
  { id: "plan", label: "Plan", suffix: ", ground floor" },
];

const BASE_AREA = 142;

export function Studio({ initial = ["kitchen", "loft"], variant = "full" }: { initial?: StudioOptionId[]; variant?: "full" | "preview" }) {
  const [selected, setSelected] = useState<Set<StudioOptionId>>(() => new Set(initial));
  const [view, setView] = useState<StudioView>("rear");
  const [split, setSplit] = useState(30);
  const [mode, setMode] = useState<"compare" | "existing" | "proposed">("compare");
  const [highlight, setHighlight] = useState(true);
  const uid = useId().replace(/:/g, "");
  const empty = useMemo(() => new Set<StudioOptionId>(), []);

  const added = STUDIO_OPTIONS.filter((o) => selected.has(o.id)).reduce((s, o) => s + o.addsArea, 0);
  const chosen = STUDIO_OPTIONS.filter((o) => selected.has(o.id));

  const toggle = (id: StudioOptionId) => {
    const next = toggleOption(selected, id);
    setSelected(next);
    if (next.has(id)) setView(STUDIO_OPTIONS.find((o) => o.id === id)!.bestView);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] border border-line bg-paper lg:grid-cols-[19rem_minmax(0,1fr)]">
      {/* Options */}
      <fieldset className="min-w-0 border-b border-line py-3 lg:border-b-0 lg:border-r lg:p-5">
        <legend className="sr-only">Proposed changes</legend>
        <p className="px-4 text-[0.875rem] font-medium lg:px-0">Add or remove changes</p>
        <ul className="mt-2 grid grid-cols-3 gap-1.5 px-4 lg:block lg:border-t lg:border-line lg:px-0">
          {STUDIO_OPTIONS.map((o) => {
            const on = selected.has(o.id);
            return (
              <li key={o.id} className={`relative border has-[:focus-visible]:outline has-[:focus-visible]:outline-1 has-[:focus-visible]:outline-offset-2 lg:border-x-0 lg:border-t-0 lg:border-line lg:bg-transparent lg:text-graphite lg:has-[:focus-visible]:outline-0 ${on ? "border-olive bg-olive text-paper" : "border-line-strong"}`}>
                <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2.5 px-1 text-center lg:items-start lg:justify-start lg:px-0 lg:py-2.5 lg:text-left">
                  <input type="checkbox" checked={on} onChange={() => toggle(o.id)} className="peer sr-only" />
                  <span aria-hidden className={`hidden h-4 w-4 shrink-0 lg:mt-[0.2rem] lg:flex items-center justify-center border transition-colors peer-focus-visible:outline peer-focus-visible:outline-1 peer-focus-visible:outline-offset-2 ${on ? "border-olive bg-olive" : "border-line-strong"}`}>
                    {on && (
                      <svg width="9" height="7" viewBox="0 0 9 7"><path d="M1 3.5 L3.4 6 L8 1" fill="none" stroke="#f5f5f1" strokeWidth="1.2" /></svg>
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[0.8125rem] font-medium leading-tight lg:hidden">{o.short}</span>
                    <span className="hidden text-[0.875rem] font-medium lg:block">{o.label}</span>
                    {variant === "full" && <span className="mt-0.5 hidden text-[0.8125rem] leading-snug body-muted lg:block">{o.description}</span>}
                    {o.requires && <span className="hidden text-[0.75rem] text-concrete-dark lg:block">Includes the single-storey side extension</span>}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex items-center justify-between px-4 text-[0.8125rem] lg:mt-4 lg:px-0">
          <button type="button" onClick={() => setSelected(new Set())} className="min-h-9 underline decoration-line-strong underline-offset-4 hover:decoration-graphite disabled:opacity-40" disabled={!selected.size}>
            Clear all
          </button>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} className="accent-olive" />
            Tint new work
          </label>
        </div>
      </fieldset>

      {/* Drawing */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-6 border-b border-line px-4 md:px-6">
        <div role="tablist" aria-label="Drawing" className="flex gap-5">
          {VIEWS.map((v) => (
            <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)} className={`relative -mb-px whitespace-nowrap py-3.5 text-[0.8125rem] ${view === v.id ? "text-graphite" : "text-graphite/55 hover:text-graphite"}`}>
              {v.label}<span className="hidden sm:inline">{v.suffix}</span>
              <span className={`absolute inset-x-0 bottom-0 h-px bg-graphite transition-transform ${view === v.id ? "scale-x-100" : "scale-x-0"}`} />
            </button>
          ))}
        </div>
          <div className="flex py-2 text-[0.75rem]" role="group" aria-label="Comparison">
            {(["compare", "existing", "proposed"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`-ml-px min-h-8 border px-2.5 first:ml-0 ${mode === m ? "relative z-10 border-graphite bg-graphite text-paper" : "border-line-strong hover:border-graphite"}`}>
                {m === "compare" ? "Compare" : m === "existing" ? "Existing" : "Proposed"}
              </button>
            ))}
          </div>
        </div>

        <div className="relative select-none bg-[#ecebe5]">
          <div className={`relative ${view === "plan" ? "aspect-[22/19] max-h-[640px]" : "aspect-[23/11.6]"} mx-auto w-full`}>
            {/* Before */}
            <div className="absolute inset-0">
              <Drawing view={view} options={empty} id={`${uid}b`} />
            </div>
            {/* After, revealed to the right of the divider */}
            <div className="absolute inset-0" style={{ clipPath: mode === "compare" ? `inset(0 0 0 ${split}%)` : mode === "existing" ? "inset(0 0 0 100%)" : "none" }}>
              <Drawing view={view} options={selected} highlightNew={highlight} id={`${uid}a`} />
            </div>
            {mode === "compare" && (
            <div className="pointer-events-none absolute inset-y-0 w-px bg-graphite" style={{ left: `${split}%` }}>
              <span className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center border border-graphite bg-paper text-[0.75rem]">
                ⇆
              </span>
            </div>
            )}
            {mode !== "proposed" && <span className="eyebrow absolute left-3 top-3 bg-paper/90 px-2 py-1">Existing</span>}
            {mode !== "existing" && <span className="eyebrow absolute right-3 top-3 bg-olive px-2 py-1 text-paper">Proposed</span>}
            {mode === "compare" && (
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              onChange={(e) => setSplit(Number(e.target.value))}
              aria-label="Compare existing and proposed: drag to move the divider"
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
            )}
          </div>
        </div>

        <div className="grid gap-4 border-t border-line p-4 md:grid-cols-3 md:gap-6 md:px-6">
          <div>
            <p className="label">Indicative floor area</p>
            <p className="figure mt-1 font-display text-[1.75rem] leading-none">
              {BASE_AREA + added} m²
            </p>
            <p className="figure mt-1 text-[0.8125rem] body-muted">{added ? `+${added} m² on the existing ${BASE_AREA} m²` : `Existing ${BASE_AREA} m²`}</p>
          </div>
          <div className="md:col-span-2">
            <p className="label">Typical consent route in England</p>
            {chosen.length ? (
              <ul className="mt-2 grid gap-x-6 text-[0.8125rem] sm:grid-cols-2">
                {chosen.map((o) => (
                  <li key={o.id} className="flex justify-between gap-3 border-b border-line py-1.5">
                    <span>{o.label}</span>
                    <span className="text-right text-concrete-dark">{o.route}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[0.875rem] body-muted">Select a change to see how it is usually consented.</p>
            )}
          </div>
        </div>
        <p className="border-t border-line bg-parchment px-4 py-3 text-[0.8125rem] leading-snug md:px-6">
          <strong className="font-medium">Conceptual visualisation only.</strong> These are not approved architectural or structural plans, and do not mean that planning permission, listed building consent or Building Regulations approval would be granted. Speak to an architect, a structural engineer and your local planning authority first.
        </p>
      </div>
    </div>
  );
}
