"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FloorPlan } from "@/features/marketplace/types";
import {
  CATALOGUE,
  FABRICS,
  FLOORS,
  STYLES,
  TIMBERS,
  WALLS,
  type Fabric,
  type FloorFinish,
  type FurnitureType,
  type PlacedItem,
  type Style,
  type Timber,
  type WallFinish,
} from "./catalogue";
import { FloorPlanSvg } from "./FloorPlanSvg";
import { CONFIGURATIONS, furnish, roomAt, type ConfigurationId } from "./layouts";
import type { PropertyScene } from "./scene";

let idCounter = 0;
const newItemId = (type: string) => `${type}-added-${++idCounter}`;

type Panel = "furniture" | "finishes" | "plan";

export interface ViewerProps {
  title: string;
  plans: FloorPlan[];
  /** Taller canvas and full controls; compact is used for previews. */
  variant?: "full" | "compact";
}

export default function Viewer({ title, plans, variant = "full" }: ViewerProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<PropertyScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const [floorIndex, setFloorIndex] = useState(0);
  const plan = plans[floorIndex];
  const [config, setConfig] = useState<ConfigurationId>("furnished");
  const [style, setStyle] = useState<Style>("contemporary");
  const [floor, setFloor] = useState<FloorFinish>("oak");
  const [wall, setWall] = useState<WallFinish>("white");
  const [cutaway, setCutaway] = useState(false);
  const [items, setItems] = useState<PlacedItem[]>(() => furnish(plans[0], "furnished", { style: "contemporary", fabric: "oatmeal", timber: "oak" }));
  const [history, setHistory] = useState<PlacedItem[][]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<string | null>(null);
  const [eye, setEye] = useState(false);
  const [panel, setPanel] = useState<Panel>("furniture");
  const [announce, setAnnounce] = useState("");

  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const commit = useCallback((next: PlacedItem[] | ((prev: PlacedItem[]) => PlacedItem[]), message?: string) => {
    setHistory((h) => [...h.slice(-30), itemsRef.current]);
    setItems((prev) => (typeof next === "function" ? next(prev) : next));
    if (message) setAnnounce(message);
  }, []);

  // Create the WebGL scene once.
  useEffect(() => {
    let cancelled = false;
    let instance: PropertyScene | null = null;
    import("./scene")
      .then(({ PropertyScene }) => {
        if (cancelled || !canvasRef.current) return;
        try {
          instance = new PropertyScene(canvasRef.current, {
            onSelect: (id) => setSelected(id),
            onMove: (id, x, z) => commit((prev) => prev.map((it) => (it.id === id ? { ...it, x, z } : it)), "Moved"),
            onRoomFocus: (id) => setActiveRoom(id),
          });
          sceneRef.current = instance;
          setReady(true);
        } catch {
          setFailed(true);
        }
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      instance?.dispose();
      sceneRef.current = null;
    };
  }, [commit]);

  useEffect(() => {
    if (ready) sceneRef.current?.setPlan(plan);
  }, [ready, plan]);
  useEffect(() => {
    if (ready) sceneRef.current?.setItems(items);
  }, [ready, items]);
  useEffect(() => {
    if (ready) sceneRef.current?.select(selected);
  }, [ready, selected]);
  useEffect(() => {
    if (ready) sceneRef.current?.setFinishes(floor, wall);
  }, [ready, floor, wall]);
  useEffect(() => {
    if (ready) sceneRef.current?.setCutaway(cutaway);
  }, [ready, cutaway]);

  const selectedItem = items.find((i) => i.id === selected) ?? null;

  const applyConfiguration = (id: ConfigurationId, p = plan, s = style) => {
    setConfig(id);
    setSelected(null);
    commit(furnish(p, id, { style: s, fabric: "oatmeal", timber: s === "classic" ? "walnut" : s === "midcentury" ? "walnut" : "oak" }), `${CONFIGURATIONS.find((c) => c.id === id)?.label} layout applied`);
  };

  const changeFloor = (i: number) => {
    setFloorIndex(i);
    setActiveRoom(null);
    setEye(false);
    applyConfiguration(config, plans[i]);
  };

  const update = (patch: Partial<PlacedItem>) => {
    if (!selected) return;
    commit((prev) => prev.map((it) => (it.id === selected ? { ...it, ...patch } : it)));
  };

  const remove = useCallback(() => {
    if (!selected) return;
    const label = CATALOGUE[itemsRef.current.find((i) => i.id === selected)?.type ?? "sofa"].label;
    commit((prev) => prev.filter((it) => it.id !== selected), `${label} removed`);
    setSelected(null);
  }, [selected, commit]);

  const rotateSelected = useCallback(
    (deg: number) => {
      if (!selected) return;
      commit((prev) => prev.map((it) => (it.id === selected ? { ...it, rot: (it.rot + deg + 360) % 360 } : it)));
    },
    [selected, commit],
  );

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      setItems(h[h.length - 1]);
      setAnnounce("Undone");
      return h.slice(0, -1);
    });
  }, []);

  const add = (type: FurnitureType) => {
    const c = sceneRef.current?.viewCentre() ?? { x: 2, z: 2 };
    const room = roomAt(plan, c.x, c.z) ?? plan.rooms[0];
    const x = Math.min(Math.max(c.x, room.x + 0.5), room.x + room.w - 0.5);
    const z = Math.min(Math.max(c.z, room.y + 0.5), room.y + room.h - 0.5);
    const id = newItemId(type);
    commit((prev) => [...prev, { id, type, style, fabric: "oatmeal", timber: style === "contemporary" ? "oak" : "walnut", x, z, rot: 0 }], `${CATALOGUE[type].label} added to ${room.name}`);
    setSelected(id);
  };

  const restyleAll = (s: Style) => {
    setStyle(s);
    commit((prev) => prev.map((it) => (CATALOGUE[it.type].fixture ? it : { ...it, style: s })), `${STYLES.find((x) => x.id === s)?.label} style applied to all furniture`);
  };

  const focusRoom = (roomId: string, eyeLevel = eye) => {
    const room = plan.rooms.find((r) => r.id === roomId);
    if (!room) return;
    setEye(eyeLevel);
    sceneRef.current?.focusRoom(room, eyeLevel);
  };

  // Keyboard shortcuts while the viewer has focus.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, select, textarea")) return;
    if ((e.key === "Delete" || e.key === "Backspace") && selected) {
      e.preventDefault();
      remove();
    } else if (e.key.toLowerCase() === "r" && selected) rotateSelected(e.shiftKey ? -90 : 90);
    else if (e.key === "Escape") setSelected(null);
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
    }
  };

  const addable = useMemo(() => Object.values(CATALOGUE).filter((s) => s.addable), []);
  const canvasHeight = variant === "full" ? "h-[46svh] min-h-[320px] lg:h-[calc(100vh-15rem)] lg:min-h-[440px] lg:max-h-[720px]" : "h-[46svh] min-h-[320px] md:h-[480px]";

  return (
    <div className="border border-line bg-paper" onKeyDown={onKeyDown}>
      <p className="sr-only" aria-live="polite">{announce}</p>

      {/* Toolbar */}
      <div className="no-scrollbar flex items-center gap-x-3 overflow-x-auto border-b border-line px-3 py-2 lg:gap-x-6 lg:px-5">
        <div className="mr-auto hidden min-w-0 lg:block">
          <p className="truncate font-serif text-[1.0625rem]">{title}</p>
        </div>
        {plans.length > 1 && (
          <Segmented label="Floor" value={String(floorIndex)} onChange={(v) => changeFloor(Number(v))} options={plans.map((p, i) => ({ value: String(i), label: p.label }))} />
        )}
        <label className="order-last flex shrink-0 items-center gap-2 text-[0.8125rem] lg:order-none">
          <span className="text-concrete-dark">Layout</span>
          <select value={config} onChange={(e) => applyConfiguration(e.target.value as ConfigurationId)} className="field-box py-1 pr-8 text-[1rem] lg:text-[0.8125rem]">
            {CONFIGURATIONS.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>
        <div className="flex shrink-0 items-center gap-1">
          <ToolButton onClick={() => { setEye(false); sceneRef.current?.overview(); }} pressed={!activeRoom && !eye}>Overview</ToolButton>
          <ToolButton onClick={() => focusRoom(activeRoom ?? plan.rooms[0].id, true)} pressed={eye}>Eye level</ToolButton>
          <ToolButton onClick={() => setCutaway((c) => !c)} pressed={cutaway}>Cut-away</ToolButton>
          <ToolButton onClick={undo} disabled={!history.length} aria-label="Undo last change">Undo</ToolButton>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_21rem]">
        {/* Canvas */}
        <div className={`relative ${canvasHeight} bg-parchment`}>
          <div ref={canvasRef} className="absolute inset-0" aria-label={`3D model of ${title}. Drag to orbit, scroll or pinch to zoom, drag furniture to move it.`} role="application" tabIndex={0} />
          {!ready && !failed && (
            <div className="absolute inset-0 flex items-center justify-center">
              <p className="eyebrow text-concrete-dark">Preparing model…</p>
            </div>
          )}
          {failed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <p className="max-w-sm text-[0.9375rem]">This device could not start the 3D viewer (WebGL is unavailable). The floor plan is shown instead.</p>
              <FloorPlanSvg plan={plan} className="max-h-[60%] w-full max-w-lg" />
            </div>
          )}
          {ready && (
            <>
              <div className="absolute bottom-3 left-3 flex flex-col border border-line bg-paper/95">
                <IconButton label="Zoom in" onClick={() => sceneRef.current?.zoom(0.8)}>+</IconButton>
                <IconButton label="Zoom out" onClick={() => sceneRef.current?.zoom(1.25)}>−</IconButton>
                <IconButton label="Rotate view left" onClick={() => sceneRef.current?.rotate(-45)}>⟲</IconButton>
                <IconButton label="Rotate view right" onClick={() => sceneRef.current?.rotate(45)}>⟳</IconButton>
              </div>
              <p className="pointer-events-none absolute bottom-4 right-4 hidden max-w-[16rem] bg-paper/90 px-3 py-2 text-right text-[0.75rem] leading-snug text-graphite/75 md:block">
                {eye ? "Drag to look around. Choose another room from the plan." : "Drag to orbit · right-drag to pan · scroll to zoom. Drag furniture to move it."}
              </p>
            </>
          )}
        </div>

        {/* Side panel */}
        <aside className="border-t border-line lg:border-l lg:border-t-0" aria-label="Viewer controls">
          <div role="tablist" className="grid grid-cols-3 border-b border-line text-[0.8125rem]">
            {(["furniture", "finishes", "plan"] as Panel[]).map((p) => (
              <button key={p} role="tab" aria-selected={panel === p} onClick={() => setPanel(p)} className={`py-3 transition-colors ${panel === p ? "bg-paper text-graphite shadow-[inset_0_-1px_0_#303438]" : "text-graphite/60 hover:text-graphite"}`}>
                {p === "plan" ? "Floor plan" : p === "furniture" ? "Furniture" : "Finishes"}
              </button>
            ))}
          </div>

          <div className="p-4 lg:max-h-[calc(100vh-18rem)] lg:min-h-[24rem] lg:overflow-y-auto lg:p-5">
            {panel === "furniture" &&
              (selectedItem ? (
                <SelectedPanel
                  item={selectedItem}
                  onChange={update}
                  onRotate={rotateSelected}
                  onRemove={remove}
                  onDone={() => setSelected(null)}
                />
              ) : (
                <div>
                  <p className="text-[0.875rem] body-muted">Tap a piece in the model to change it, or add one to the room in view.</p>
                  <ul aria-label="Add furniture" className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:grid lg:grid-cols-2 lg:gap-0 lg:border-l lg:border-t lg:border-line lg:px-0">
                    {addable.map((s) => (
                      <li key={s.type} className="shrink-0 border border-line-strong lg:border-l-0 lg:border-t-0 lg:border-line">
                        <button onClick={() => add(s.type)} className="flex min-h-11 w-full items-center justify-between gap-3 whitespace-nowrap px-3 lg:whitespace-normal text-left text-[0.8125rem] transition-colors hover:bg-parchment">
                          {s.label}
                          <span aria-hidden className="text-concrete">+</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 hidden text-[0.75rem] text-concrete-dark lg:block">{items.length} pieces in this layout. Keyboard: R rotates, Delete removes, Ctrl+Z undoes.</p>
                </div>
              ))}

            {panel === "finishes" && (
              <div className="space-y-4 lg:space-y-6">
                <div>
                  <p className="label">Furniture style, all pieces</p>
                  <div className="mt-2 grid grid-cols-3 gap-1 lg:grid-cols-1">
                    {STYLES.map((s) => (
                      <OptionRow key={s.id} selected={style === s.id} onClick={() => restyleAll(s.id)}>{s.label}</OptionRow>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="label">Floor</p>
                  <div className="mt-2 grid grid-cols-2 gap-1 lg:grid-cols-1">
                    {FLOORS.map((f) => (
                      <OptionRow key={f.id} selected={floor === f.id} onClick={() => setFloor(f.id)}>{f.label}</OptionRow>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="label">Walls</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {WALLS.map((w) => (
                      <Swatch key={w.id} hex={w.hex} label={w.label} selected={wall === w.id} onClick={() => setWall(w.id)} />
                    ))}
                  </div>
                  <p className="mt-2 text-[0.8125rem] body-muted">{WALLS.find((w) => w.id === wall)?.label}</p>
                </div>
              </div>
            )}

            {panel === "plan" && (
              <div>
                <p className="text-[0.875rem] body-muted">Select a room to move to it.</p>
                <FloorPlanSvg plan={plan} items={items} selectedItem={selected} activeRoom={activeRoom} onRoomClick={(id) => focusRoom(id)} className="mt-3 max-h-[20rem] w-full" showDimensions={false} />
                <ul className="mt-3 border-t border-line text-[0.8125rem]">
                  {plan.rooms.map((r) => (
                    <li key={r.id} className="flex items-center justify-between border-b border-line py-2">
                      <button onClick={() => focusRoom(r.id, false)} className={`text-left hover:underline ${activeRoom === r.id ? "font-medium" : ""}`}>{r.name}</button>
                      <span className="flex items-center gap-3">
                        <span className="figure text-concrete-dark">{(r.w * r.h).toFixed(1)} m²</span>
                        {r.kind !== "garden" && r.w * r.h > 4 && (
                          <button onClick={() => focusRoom(r.id, true)} className="text-graphite/70 underline decoration-line-strong underline-offset-2 hover:text-graphite">Stand here</button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </aside>
      </div>
      <p className="border-t border-line px-4 py-3 text-[0.75rem] text-concrete-dark md:px-5">
        Built from the measured floor plan. Furniture and finishes are illustrative; check dimensions before buying furniture.
      </p>
    </div>
  );
}

function SelectedPanel({ item, onChange, onRotate, onRemove, onDone }: { item: PlacedItem; onChange: (p: Partial<PlacedItem>) => void; onRotate: (d: number) => void; onRemove: () => void; onDone: () => void }) {
  const spec = CATALOGUE[item.type];
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="heading-s">{spec.label}</p>
        <button onClick={onDone} className="text-[0.8125rem] text-graphite/70 underline decoration-line-strong underline-offset-2 hover:text-graphite">Done</button>
      </div>
      <p className="figure mt-1 text-[0.8125rem] text-concrete-dark">
        {Math.round(spec.w * 100)} × {Math.round(spec.d * 100)} × {Math.round(spec.h * 100)} cm
      </p>
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <button className="btn btn-secondary !min-h-11 px-3 text-[0.8125rem]" aria-label="Rotate left" onClick={() => onRotate(-90)}>⟲ Left</button>
        <button className="btn btn-secondary !min-h-11 px-3 text-[0.8125rem]" aria-label="Rotate right" onClick={() => onRotate(90)}>Right ⟳</button>
        <button className="btn btn-secondary !min-h-11 px-3 text-[0.8125rem]" onClick={onRemove}>Remove</button>
      </div>

      {!spec.fixture && (
        <div className="mt-4 lg:mt-6">
          <p className="label">Style</p>
          <div className="mt-2 grid grid-cols-3 gap-1 lg:grid-cols-1">
            {STYLES.map((s) => (
              <OptionRow key={s.id} selected={item.style === s.id} onClick={() => onChange({ style: s.id })}>{s.label}</OptionRow>
            ))}
          </div>
        </div>
      )}
      {spec.usesFabric && (
        <div className="mt-4 lg:mt-6">
          <p className="label">Upholstery</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {FABRICS.map((f) => (
              <Swatch key={f.id} hex={f.hex} label={f.label} selected={item.fabric === f.id} onClick={() => onChange({ fabric: f.id as Fabric })} />
            ))}
          </div>
          <p className="mt-2 text-[0.8125rem] body-muted">{FABRICS.find((f) => f.id === item.fabric)?.label}</p>
        </div>
      )}
      {spec.usesTimber && (
        <div className="mt-4 lg:mt-6">
          <p className="label">Timber</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {TIMBERS.map((t) => (
              <Swatch key={t.id} hex={t.hex} label={t.label} selected={item.timber === t.id} onClick={() => onChange({ timber: t.id as Timber })} />
            ))}
          </div>
          <p className="mt-2 text-[0.8125rem] body-muted">{TIMBERS.find((t) => t.id === item.timber)?.label}</p>
        </div>
      )}
      <p className="mt-4 text-[0.75rem] text-concrete-dark">Drag the piece in the model to move it. Positions snap to 5 cm.</p>
    </div>
  );
}

function ToolButton({ children, pressed, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { pressed?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={`min-h-9 whitespace-nowrap border px-3 text-[0.8125rem] transition-colors disabled:opacity-40 ${pressed ? "border-graphite bg-graphite text-paper" : "border-line-strong hover:border-graphite"}`}
      {...rest}
    >
      {children}
    </button>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="flex h-10 w-10 items-center justify-center border-b border-line text-[1rem] last:border-b-0 hover:bg-parchment">
      {children}
    </button>
  );
}

function Segmented({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="flex shrink-0 items-center gap-2 text-[0.8125rem]" role="group" aria-label={label}>
      <span className="text-concrete-dark">{label}</span>
      <div className="flex">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={`-ml-px min-h-9 whitespace-nowrap border px-3 first:ml-0 ${value === o.value ? "relative z-10 border-graphite bg-graphite text-paper" : "border-line-strong hover:border-graphite"}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function OptionRow({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} className={`flex items-center justify-between border px-3 py-2 text-left text-[0.8125rem] transition-colors ${selected ? "border-graphite" : "border-line hover:border-line-strong"}`}>
      {children}
      <span aria-hidden className={`h-1.5 w-1.5 ${selected ? "bg-graphite" : "bg-transparent"}`} />
    </button>
  );
}

function Swatch({ hex, label, selected, onClick }: { hex: string; label: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} aria-pressed={selected} title={label} onClick={onClick} className={`h-9 w-9 border p-[3px] ${selected ? "border-graphite" : "border-line"}`}>
      <span className="block h-full w-full" style={{ backgroundColor: hex }} />
    </button>
  );
}
