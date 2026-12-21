import type { ReactNode } from "react";
import type { StudioOptionId, StudioView } from "./options";

/**
 * Measured architectural drawings of a demonstration Edwardian semi-detached house,
 * in metres. Each option adds or alters elements; new work can be tinted.
 */

const C = {
  ink: "#303438",
  brick: "#b8a48d",
  brickLine: "#9f8b75",
  stone: "#e3ded1",
  render: "#ecebe5",
  slate: "#6b7175",
  slateLine: "#5a6064",
  glass: "#c9d2d3",
  frame: "#f5f5f1",
  steel: "#34383a",
  door: "#303438",
  doorNew: "#343a35",
  ground: "#8d969a",
  timber: "#9c8466",
  newTint: "#343a35",
  floor: "#f5f5f1",
};

interface Props {
  view: StudioView;
  options: Set<StudioOptionId>;
  highlightNew?: boolean;
  id: string;
}

export function Drawing({ view, options, highlightNew = false, id }: Props) {
  const vb = view === "plan" ? "-5 -3 22 19" : "-5.5 -10.5 23 11.6";
  return (
    <svg viewBox={vb} className="block h-full w-full" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <pattern id={`${id}-brick`} width="0.6" height="0.3" patternUnits="userSpaceOnUse">
          <rect width="0.6" height="0.3" fill={C.brick} />
          <path d="M0 0.3 H0.6 M0.3 0 V0.15 M0 0.15 H0.6 M0.0 0.15 V0.3" stroke={C.brickLine} strokeWidth="0.012" fill="none" />
        </pattern>
        <pattern id={`${id}-slate`} width="0.5" height="0.22" patternUnits="userSpaceOnUse">
          <rect width="0.5" height="0.22" fill={C.slate} />
          <path d="M0 0.22 H0.5 M0.25 0 V0.22" stroke={C.slateLine} strokeWidth="0.012" />
        </pattern>
        <pattern id={`${id}-board`} width="0.15" height="1" patternUnits="userSpaceOnUse">
          <rect width="0.15" height="1" fill={C.timber} />
          <path d="M0 0 V1" stroke="#7f6a50" strokeWidth="0.012" />
        </pattern>
        <pattern id={`${id}-hatch`} width="0.35" height="0.35" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0 V0.35" stroke={C.ground} strokeWidth="0.02" />
        </pattern>
      </defs>
      {view === "plan" ? <Plan options={options} highlightNew={highlightNew} id={id} /> : <Elevation view={view} options={options} highlightNew={highlightNew} id={id} />}
    </svg>
  );
}

// ── Elevations ──────────────────────────────────────────────────────────

function Elevation({ view, options, highlightNew, id }: { view: "front" | "rear"; options: Set<StudioOptionId>; highlightNew: boolean; id: string }) {
  const has = (o: StudioOptionId) => options.has(o);
  const brick = `url(#${id}-brick)`;
  const slate = `url(#${id}-slate)`;
  // Rear elevation is drawn as seen from the garden, so the sides swap.
  const mirror = view === "rear";
  const W = 8;
  const sideLeft = (
    <g key="ds">
      <g>
        <rect x={-3.2} y={0} width={3.2} height={5.3} fill={brick} stroke={C.ink} strokeWidth={0.03} />
        <polygon points={`-3.45,5.3 0,5.3 0,7.7 -1.6,7.7`} fill={slate} stroke={C.ink} strokeWidth={0.03} />
        <Window x={-2.5} y={view === "front" ? 1.0 : 0.9} w={1.8} h={view === "front" ? 1.4 : 1.5} sash={has("windows")} />
        <Window x={-2.3} y={3.5} w={1.4} h={1.3} sash={has("windows")} />
        {highlightNew && <Tint x={-3.2} y={0} w={3.2} h={5.3} />}
      </g>
    </g>
  );

  const rightX = W;
  const rightW = 3.4;
  const sideRight = has("singleStorey") ? (
    <g key="ss">
      {has("bedroom") ? (
        <>
          <rect x={rightX} y={0} width={rightW} height={5.3} fill={brick} stroke={C.ink} strokeWidth={0.03} />
          <polygon points={`${rightX},5.3 ${rightX + rightW + 0.25},5.3 ${rightX + rightW - 1.4},7.7 ${rightX},7.7`} fill={slate} stroke={C.ink} strokeWidth={0.03} />
          <Window x={rightX + 0.9} y={3.5} w={1.6} h={1.3} sash={has("windows")} />
        </>
      ) : (
        <>
          <rect x={rightX} y={0} width={rightW} height={3.1} fill={brick} stroke={C.ink} strokeWidth={0.03} />
          <rect x={rightX - 0.02} y={3.1} width={rightW + 0.04} height={0.25} fill={C.stone} stroke={C.ink} strokeWidth={0.03} />
        </>
      )}
      {view === "front" ? <Window x={rightX + 0.6} y={0.9} w={2.2} h={1.5} sash={has("windows")} /> : <Glazing x={rightX + 0.4} y={0} w={2.6} h={2.3} />}
      {highlightNew && <Tint x={rightX} y={0} w={rightW} h={has("bedroom") ? 5.3 : 3.35} />}
    </g>
  ) : null;

  const garageX = rightX + (has("singleStorey") ? rightW : 0);
  const garage = has("garage") ? (
    <g key="gar">
      <rect x={garageX} y={0} width={3.2} height={2.6} fill={brick} stroke={C.ink} strokeWidth={0.03} />
      <polygon points={`${garageX - 0.15},2.6 ${garageX + 3.35},2.6 ${garageX + 1.6},3.9`} fill={slate} stroke={C.ink} strokeWidth={0.03} />
      {view === "front" ? (
        <rect x={garageX + 0.35} y={0} width={2.5} height={2.15} fill={`url(#${id}-board)`} stroke={C.ink} strokeWidth={0.03} />
      ) : (
        <rect x={garageX + 1.9} y={0} width={0.9} height={2.05} fill={C.door} stroke={C.ink} strokeWidth={0.03} />
      )}
      {highlightNew && <Tint x={garageX} y={0} w={3.2} h={2.6} />}
    </g>
  ) : null;

  // Main house.
  const house = (
    <g key="house">
      {/* Chimneys */}
      <rect x={0.7} y={7.2} width={0.8} height={2.1} fill={brick} stroke={C.ink} strokeWidth={0.03} />
      <rect x={0.62} y={9.2} width={0.96} height={0.15} fill={C.stone} stroke={C.ink} strokeWidth={0.02} />
      <rect x={6.5} y={7.2} width={0.8} height={2.1} fill={brick} stroke={C.ink} strokeWidth={0.03} />
      <rect x={6.42} y={9.2} width={0.96} height={0.15} fill={C.stone} stroke={C.ink} strokeWidth={0.02} />
      {/* Walls and roof */}
      <rect x={0} y={0} width={W} height={5.6} fill={brick} stroke={C.ink} strokeWidth={0.035} />
      <rect x={0} y={2.85} width={W} height={0.12} fill={C.stone} />
      <polygon points={`-0.3,5.6 ${W + 0.3},5.6 ${W - 1.8},8.4 1.8,8.4`} fill={slate} stroke={C.ink} strokeWidth={0.035} />
      <line x1={-0.3} y1={5.6} x2={W + 0.3} y2={5.6} stroke={C.ink} strokeWidth={0.08} />
      {view === "front" ? (
        <>
          {/* Canted bay */}
          <rect x={0.7} y={0} width={2.6} height={2.85} fill={C.stone} stroke={C.ink} strokeWidth={0.03} />
          <Window x={0.95} y={0.75} w={2.1} h={1.75} sash={has("windows")} />
          <polygon points="0.55,2.85 3.45,2.85 3.2,3.2 0.8,3.2" fill={slate} stroke={C.ink} strokeWidth={0.02} />
          <Window x={1.0} y={3.55} w={2.0} h={1.55} sash={has("windows")} />
          <Window x={3.95} y={3.75} w={0.9} h={1.2} sash={has("windows")} />
          <Window x={5.4} y={3.55} w={1.8} h={1.55} sash={has("windows")} />
          {/* Porch and door */}
          <rect x={4.85} y={2.3} width={2.6} height={0.18} fill={C.stone} stroke={C.ink} strokeWidth={0.02} />
          <Door x={5.55} y={0} w={1.0} h={2.15} replaced={has("windows")} />
          <Window x={4.0} y={0.9} w={0.8} h={1.3} sash={has("windows")} />
          <rect x={5.2} y={-0.05} width={1.7} height={0.12} fill={C.stone} stroke={C.ink} strokeWidth={0.02} />
        </>
      ) : (
        <>
          <Window x={0.9} y={3.55} w={1.8} h={1.5} sash={has("windows")} />
          <Window x={3.6} y={3.75} w={0.8} h={1.2} sash={has("windows")} />
          <Window x={5.3} y={3.55} w={1.8} h={1.5} sash={has("windows")} />
          {!has("kitchen") && (
            <>
              <Window x={0.9} y={0.9} w={1.9} h={1.5} sash={has("windows")} />
              <Door x={4.9} y={0} w={0.95} h={2.1} replaced={has("windows")} glazed />
              <Window x={6.2} y={0.9} w={1.2} h={1.3} sash={has("windows")} />
            </>
          )}
        </>
      )}
      {has("loft") &&
        (view === "front" ? (
          <g>
            <Rooflight x={2.6} y={6.4} />
            <Rooflight x={4.6} y={6.4} />
          </g>
        ) : (
          <g>
            <rect x={1.6} y={5.9} width={4.8} height={2.4} fill={C.render} stroke={C.ink} strokeWidth={0.035} />
            <rect x={1.5} y={8.3} width={5.0} height={0.12} fill={C.steel} />
            <Glazing x={2.0} y={6.25} w={2.3} h={1.6} />
            <Window x={4.9} y={6.6} w={1.0} h={1.1} sash={false} />
            {highlightNew && <Tint x={1.5} y={5.9} w={5.0} h={2.52} />}
          </g>
        ))}
    </g>
  );

  const rear = view === "rear" && (
    <g key="rear">
      {has("kitchen") && (
        <g>
          <rect x={-0.05} y={0} width={W + 0.1} height={3.15} fill={brick} stroke={C.ink} strokeWidth={0.035} />
          <rect x={-0.1} y={3.15} width={W + 0.2} height={0.2} fill={C.stone} stroke={C.ink} strokeWidth={0.02} />
          <polygon points="2.2,3.35 5.0,3.35 4.6,3.95 2.6,3.95" fill={C.glass} stroke={C.steel} strokeWidth={0.05} />
          <Glazing x={0.6} y={0} w={5.2} h={2.6} />
          <Window x={6.4} y={0.9} w={1.1} h={1.5} sash={false} />
          {highlightNew && <Tint x={-0.1} y={0} w={W + 0.2} h={3.35} />}
        </g>
      )}
      {has("conservatory") && (
        <g>
          <rect x={4.3} y={0} width={3.6} height={0.6} fill={brick} stroke={C.ink} strokeWidth={0.03} />
          <rect x={4.3} y={0.6} width={3.6} height={1.95} fill={C.glass} stroke={C.ink} strokeWidth={0.03} />
          {[0, 1, 2, 3, 4].map((i) => (
            <line key={i} x1={4.3 + i * 0.9} x2={4.3 + i * 0.9} y1={0.6} y2={2.55} stroke={C.frame} strokeWidth={0.06} />
          ))}
          <polygon points="4.2,2.55 8.0,2.55 8.0,3.4 4.2,3.4" fill={C.glass} stroke={C.ink} strokeWidth={0.03} />
          <line x1={4.2} x2={8} y1={1.6} y2={1.6} stroke={C.frame} strokeWidth={0.05} />
          {highlightNew && <Tint x={4.2} y={0} w={3.8} h={3.4} />}
        </g>
      )}
    </g>
  );

  const content = [house, rear, has("doubleStorey") ? sideLeft : null, sideRight, garage];

  return (
    <g transform="scale(1,-1)">
      {/* Ground and boundary */}
      <rect x={-5.5} y={-0.6} width={23} height={0.6} fill={`url(#${id}-hatch)`} />
      <line x1={-5.5} x2={17.5} y1={0} y2={0} stroke={C.ink} strokeWidth={0.05} />
      <Tree x={-4.6} h={6.2} />
      <Tree x={16.2} h={7.4} />
      <g transform={mirror ? `translate(${W},0) scale(-1,1)` : undefined}>{content}</g>
    </g>
  );
}

function Tint({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return <rect x={x} y={y} width={w} height={h} fill={C.newTint} opacity={0.16} style={{ pointerEvents: "none" }} />;
}

function Window({ x, y, w, h, sash }: { x: number; y: number; w: number; h: number; sash: boolean }) {
  const bars: ReactNode[] = [];
  if (sash) {
    // Timber sliding sash: meeting rail and glazing bars.
    const cols = w > 1.4 ? 3 : 2;
    for (let i = 1; i < cols; i++) bars.push(<line key={`v${i}`} x1={x + (w / cols) * i} x2={x + (w / cols) * i} y1={y} y2={y + h} stroke={C.frame} strokeWidth={0.035} />);
    bars.push(<line key="m" x1={x} x2={x + w} y1={y + h / 2} y2={y + h / 2} stroke={C.frame} strokeWidth={0.07} />);
    bars.push(<line key="h1" x1={x} x2={x + w} y1={y + h * 0.25} y2={y + h * 0.25} stroke={C.frame} strokeWidth={0.03} />);
    bars.push(<line key="h2" x1={x} x2={x + w} y1={y + h * 0.75} y2={y + h * 0.75} stroke={C.frame} strokeWidth={0.03} />);
  } else {
    // Existing replacement casement: one transom, one mullion.
    bars.push(<line key="t" x1={x} x2={x + w} y1={y + h * 0.72} y2={y + h * 0.72} stroke={C.frame} strokeWidth={0.06} />);
    if (w > 1.2) bars.push(<line key="mu" x1={x + w / 2} x2={x + w / 2} y1={y} y2={y + h} stroke={C.frame} strokeWidth={0.06} />);
  }
  return (
    <g>
      <rect x={x - 0.06} y={y - 0.12} width={w + 0.12} height={0.12} fill={C.stone} stroke={C.ink} strokeWidth={0.02} />
      <rect x={x - 0.04} y={y + h} width={w + 0.08} height={0.16} fill={C.stone} stroke={C.ink} strokeWidth={0.02} />
      <rect x={x} y={y} width={w} height={h} fill={C.glass} stroke={C.frame} strokeWidth={0.07} />
      {bars}
      <rect x={x} y={y} width={w} height={h} fill="none" stroke={C.ink} strokeWidth={0.02} />
    </g>
  );
}

function Glazing({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const bays = Math.max(2, Math.round(w / 0.85));
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={C.glass} stroke={C.steel} strokeWidth={0.06} />
      {Array.from({ length: bays - 1 }, (_, i) => (
        <line key={i} x1={x + (w / bays) * (i + 1)} x2={x + (w / bays) * (i + 1)} y1={y} y2={y + h} stroke={C.steel} strokeWidth={0.045} />
      ))}
      <line x1={x} x2={x + w} y1={y + h * 0.78} y2={y + h * 0.78} stroke={C.steel} strokeWidth={0.035} />
    </g>
  );
}

function Door({ x, y, w, h, replaced, glazed = false }: { x: number; y: number; w: number; h: number; replaced: boolean; glazed?: boolean }) {
  return (
    <g>
      {replaced && !glazed && <rect x={x} y={y + h} width={w} height={0.4} fill={C.glass} stroke={C.ink} strokeWidth={0.025} />}
      <rect x={x} y={y} width={w} height={h} fill={replaced ? C.doorNew : glazed ? C.glass : "#7b7f80"} stroke={C.ink} strokeWidth={0.03} />
      {replaced ? (
        <>
          <rect x={x + 0.15} y={y + 0.25} width={w - 0.3} height={0.7} fill="none" stroke="#5a6158" strokeWidth={0.02} />
          <rect x={x + 0.15} y={y + 1.15} width={w - 0.3} height={0.8} fill="none" stroke="#5a6158" strokeWidth={0.02} />
          <circle cx={x + w - 0.15} cy={y + 1.05} r={0.035} fill="#b4995f" />
        </>
      ) : (
        <rect x={x + 0.2} y={y + 1.1} width={w - 0.4} height={0.7} fill={C.glass} stroke={C.ink} strokeWidth={0.015} />
      )}
    </g>
  );
}

function Rooflight({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <polygon points={`${x},${y} ${x + 0.8},${y} ${x + 0.72},${y + 1.05} ${x + 0.08},${y + 1.05}`} fill={C.glass} stroke={C.steel} strokeWidth={0.05} />
    </g>
  );
}

function Tree({ x, h }: { x: number; h: number }) {
  return (
    <g stroke={C.ground} strokeWidth={0.03} fill="none" opacity={0.8}>
      <line x1={x} x2={x} y1={0} y2={h * 0.55} />
      <ellipse cx={x} cy={h * 0.66} rx={h * 0.2} ry={h * 0.32} />
      <line x1={x} x2={x - 0.5} y1={h * 0.45} y2={h * 0.62} />
      <line x1={x} x2={x + 0.45} y1={h * 0.5} y2={h * 0.7} />
    </g>
  );
}

// ── Ground-floor plan ───────────────────────────────────────────────────

function Plan({ options, highlightNew, id }: { options: Set<StudioOptionId>; highlightNew: boolean; id: string }) {
  const has = (o: StudioOptionId) => options.has(o);
  const wall = { stroke: C.ink, strokeWidth: 0.22, fill: "none", strokeLinecap: "square" as const };
  const part = { stroke: C.ink, strokeWidth: 0.1 };
  const label = (x: number, y: number, t: string, sub?: string) => (
    <g style={{ pointerEvents: "none" }}>
      <text x={x} y={y} textAnchor="middle" fontSize={0.38} fill={C.ink} style={{ fontFamily: "var(--font-sans)" }}>{t}</text>
      {sub && <text x={x} y={y + 0.5} textAnchor="middle" fontSize={0.3} fill="#6b7377" style={{ fontFamily: "var(--font-sans)" }}>{sub}</text>}
    </g>
  );
  const newRoom = (x: number, y: number, w: number, h: number, name: string, sub: string) => (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={C.floor} />
      {highlightNew && <rect x={x} y={y} width={w} height={h} fill={C.newTint} opacity={0.12} />}
      <rect x={x} y={y} width={w} height={h} {...wall} />
      {label(x + w / 2, y + h / 2, name, sub)}
    </g>
  );

  return (
    <g>
      <rect x={-5} y={-3} width={22} height={19} fill={C.render} />
      <rect x={-5} y={-3} width={22} height={2.4} fill={`url(#${id}-hatch)`} opacity={0.6} />
      <text x={4} y={-1.4} textAnchor="middle" fontSize={0.34} fill="#6b7377" style={{ fontFamily: "var(--font-sans)", letterSpacing: "0.1em" }}>STREET</text>

      {/* Existing house */}
      <rect x={0} y={0} width={8} height={9} fill={C.floor} />
      <rect x={0} y={0} width={8} height={9} {...wall} />
      <line x1={0} x2={4.6} y1={4.4} y2={4.4} {...part} />
      <line x1={4.6} x2={4.6} y1={0} y2={9} {...part} strokeDasharray={has("interior") ? "0.25 0.15" : undefined} />
      <line x1={4.6} x2={8} y1={3.0} y2={3.0} {...part} />
      <line x1={6.0} x2={6.0} y1={3.0} y2={9} {...part} strokeDasharray={has("interior") ? "0.25 0.15" : undefined} />
      {has("interior") && <rect x={0} y={4.4} width={8} height={4.6} fill={C.newTint} opacity={highlightNew ? 0.1 : 0} />}
      {label(2.3, 2.2, "Sitting room", "4.6 × 4.4 m")}
      {label(6.3, 1.5, "Hall")}
      {has("interior") ? (
        <>
          {label(3.0, 6.9, "Kitchen / Dining", "8.0 × 4.6 m, open plan")}
          <rect x={4.9} y={5.9} width={2.0} height={0.9} fill="none" stroke={C.ink} strokeWidth={0.05} />
          <text x={5.9} y={6.48} textAnchor="middle" fontSize={0.26} fill="#6b7377" style={{ fontFamily: "var(--font-sans)" }}>Island</text>
        </>
      ) : (
        <>
          {label(2.3, 6.9, "Dining room", "4.6 × 4.6 m")}
          {label(5.3, 6.2, "Utility")}
          {label(7.0, 6.2, "Kitchen")}
        </>
      )}
      {/* Kitchen units along the rear wall */}
      <rect x={has("interior") ? 0.3 : 6.1} y={8.25} width={has("interior") ? 3.6 : 1.75} height={0.6} fill="none" stroke={C.ink} strokeWidth={0.04} />

      {has("doubleStorey") && newRoom(-3.2, 0.6, 3.2, 7.6, "Study", "3.2 × 7.6 m · bedroom over")}
      {has("singleStorey") && newRoom(8, 1.0, 3.4, 7.0, has("bedroom") ? "Snug" : "Snug / Utility", has("bedroom") ? "3.4 × 7.0 m · bedroom over" : "3.4 × 7.0 m")}
      {has("garage") && newRoom(has("singleStorey") ? 11.4 : 8, 0.4, 3.2, 5.4, "Garage", "3.2 × 5.4 m")}
      {has("kitchen") && newRoom(0, 9, 8, 4, "Kitchen extension", "8.0 × 4.0 m · roof lantern")}
      {has("conservatory") && newRoom(4.4, 9, 3.6, 3.4, "Conservatory", "3.6 × 3.4 m")}
      {has("loft") && (
        <g>
          <text x={4} y={-0.4} textAnchor="middle" fontSize={0.3} fill="#6b7377" style={{ fontFamily: "var(--font-sans)" }}>Loft conversion on the second floor (not shown on this plan)</text>
        </g>
      )}

      {/* Garden */}
      <text x={4} y={15.1} textAnchor="middle" fontSize={0.34} fill="#6b7377" style={{ fontFamily: "var(--font-sans)", letterSpacing: "0.1em" }}>GARDEN</text>
      {/* North point */}
      <g transform="translate(15.6 -1.6)">
        <path d="M0 -0.5 L0.22 0.2 L0 0.05 L-0.22 0.2 Z" fill={C.ink} />
      </g>
    </g>
  );
}
