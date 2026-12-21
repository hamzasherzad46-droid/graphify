import type { FloorPlan } from "@/features/marketplace/types";
import { footprint, type PlacedItem } from "./catalogue";
import { collectSegments, connects, isOpenPlan } from "./geometry";
import { planBounds } from "./layouts";

/**
 * Architectural floor plan drawn from the same room data as the 3D model:
 * heavy external walls, light partitions, door openings and room dimensions.
 */
export function FloorPlanSvg({
  plan,
  items = [],
  selectedItem,
  activeRoom,
  onRoomClick,
  showDimensions = true,
  className = "",
  title,
}: {
  plan: FloorPlan;
  items?: PlacedItem[];
  selectedItem?: string | null;
  activeRoom?: string | null;
  onRoomClick?: (roomId: string) => void;
  showDimensions?: boolean;
  className?: string;
  title?: string;
}) {
  const b = planBounds(plan);
  const pad = 0.8;
  const segs = collectSegments(plan);
  const large = Math.max(b.w, b.d) > 20;
  const font = large ? Math.max(b.w, b.d) / 38 : 0.34;

  return (
    <svg viewBox={`${-pad} ${-pad} ${b.w + pad * 2} ${b.d + pad * 2}`} className={className} role="img" aria-label={title ?? `Floor plan: ${plan.label}`}>
      <title>{title ?? `Floor plan: ${plan.label}`}</title>
      {plan.rooms.map((r) => {
        const active = activeRoom === r.id;
        const interactive = Boolean(onRoomClick);
        return (
          <g
            key={r.id}
            onClick={interactive ? () => onRoomClick!(r.id) : undefined}
            onKeyDown={interactive ? (e) => (e.key === "Enter" || e.key === " ") && onRoomClick!(r.id) : undefined}
            tabIndex={interactive ? 0 : undefined}
            role={interactive ? "button" : undefined}
            aria-label={interactive ? `View ${r.name}` : undefined}
            className={interactive ? "cursor-pointer outline-none [&:focus-visible>rect]:stroke-graphite" : undefined}
          >
            <rect
              x={r.x}
              y={r.y}
              width={r.w}
              height={r.h}
              fill={r.kind === "garden" ? "#dcdccf" : active ? "#dcd8cc" : "#f5f5f1"}
              stroke="#8d969a"
              strokeWidth={0.02}
              className={interactive ? "transition-[fill] duration-300 hover:fill-[#e8e5dc]" : undefined}
            />
            {r.kind === "garden" && <GardenHatch r={r} />}
            <text x={r.x + r.w / 2} y={r.y + r.h / 2 - (showDimensions ? font * 0.35 : -font * 0.3)} textAnchor="middle" fontSize={font} fill="#303438" style={{ fontFamily: "var(--font-sans)", letterSpacing: "0.02em", pointerEvents: "none" }}>
              {fitLabel(r.name, r.w, font)}
            </text>
            {showDimensions && (
              <text x={r.x + r.w / 2} y={r.y + r.h / 2 + font * 1.05} textAnchor="middle" fontSize={font * 0.82} fill="#6b7377" style={{ fontFamily: "var(--font-sans)", fontVariantNumeric: "tabular-nums", pointerEvents: "none" }}>
                {r.w.toFixed(1)} × {r.h.toFixed(1)} m
              </text>
            )}
          </g>
        );
      })}

      {items.map((it) => {
        const fp = footprint(it);
        const sel = it.id === selectedItem;
        return (
          <rect
            key={it.id}
            x={it.x - fp.w / 2}
            y={it.z - fp.d / 2}
            width={fp.w}
            height={fp.d}
            fill={sel ? "#343a35" : it.type === "rug" ? "none" : "#8d969a"}
            fillOpacity={sel ? 0.9 : 0.35}
            stroke={sel ? "#343a35" : "#6b7377"}
            strokeWidth={0.015}
            style={{ pointerEvents: "none" }}
          />
        );
      })}

      {segs.map((s, i) => {
        const ext = !s.roomA || !s.roomB;
        const garden = s.roomA?.kind === "garden" || s.roomB?.kind === "garden";
        if (s.roomA?.kind === "garden" && s.roomB?.kind === "garden") return null;
        const w = garden && ext ? 0.04 : ext || garden ? 0.2 : 0.09;
        const len = s.b - s.a;
        let gap: [number, number] | null = null;
        if (!ext && !garden && connects(s.roomA!, s.roomB!) && len >= 1) {
          const gw = isOpenPlan(s.roomA!, s.roomB!) ? Math.min(len - 0.5, 2.6) : 0.86;
          gap = [s.a + (len - gw) / 2, s.a + (len + gw) / 2];
        }
        if (garden && !ext) {
          const gw = Math.min(len * 0.6, 3.6);
          gap = [s.a + (len - gw) / 2, s.a + (len + gw) / 2];
        }
        const parts: [number, number][] = gap ? [[s.a, gap[0]], [gap[1], s.b]] : [[s.a, s.b]];
        return (
          <g key={i}>
            {parts.map(([a, bb], j) =>
              s.axis === "x" ? (
                <line key={j} x1={a} x2={bb} y1={s.c} y2={s.c} stroke="#303438" strokeWidth={w} strokeLinecap="square" />
              ) : (
                <line key={j} x1={s.c} x2={s.c} y1={a} y2={bb} stroke="#303438" strokeWidth={w} strokeLinecap="square" />
              ),
            )}
            {gap && garden && (s.axis === "x" ? <line x1={gap[0]} x2={gap[1]} y1={s.c} y2={s.c} stroke="#8d969a" strokeWidth={0.05} /> : <line x1={s.c} x2={s.c} y1={gap[0]} y2={gap[1]} stroke="#8d969a" strokeWidth={0.05} />)}
          </g>
        );
      })}

      {/* North point and scale bar. */}
      <g transform={`translate(${b.w + pad * 0.45} ${-pad * 0.45})`} style={{ pointerEvents: "none" }}>
        <path d={`M0 ${-font * 0.9} L${font * 0.35} ${font * 0.3} L0 0 L${-font * 0.35} ${font * 0.3} Z`} fill="#303438" />
      </g>
      <g transform={`translate(0 ${b.d + pad * 0.55})`} style={{ pointerEvents: "none" }}>
        <line x1={0} x2={large ? 10 : 2} y1={0} y2={0} stroke="#303438" strokeWidth={0.04} />
        <line x1={0} x2={0} y1={-0.1} y2={0.1} stroke="#303438" strokeWidth={0.03} />
        <line x1={large ? 10 : 2} x2={large ? 10 : 2} y1={-0.1} y2={0.1} stroke="#303438" strokeWidth={0.03} />
        <text x={(large ? 10 : 2) + font * 0.6} y={font * 0.3} fontSize={font * 0.8} fill="#6b7377" style={{ fontFamily: "var(--font-sans)" }}>
          {large ? "10 m" : "2 m"}
        </text>
      </g>
    </svg>
  );
}

function fitLabel(name: string, w: number, font: number) {
  const max = Math.floor(w / (font * 0.55));
  return name.length > max ? `${name.slice(0, Math.max(3, max - 1))}…` : name;
}

function GardenHatch({ r }: { r: { x: number; y: number; w: number; h: number } }) {
  const lines = [];
  for (let d = 0.5; d < r.w + r.h; d += 0.5) {
    const x1 = r.x + Math.max(0, d - r.h);
    const y1 = r.y + Math.min(d, r.h);
    const x2 = r.x + Math.min(d, r.w);
    const y2 = r.y + Math.max(0, d - r.w);
    lines.push(<line key={d} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#b9bcae" strokeWidth={0.015} />);
  }
  return <g style={{ pointerEvents: "none" }}>{lines}</g>;
}
