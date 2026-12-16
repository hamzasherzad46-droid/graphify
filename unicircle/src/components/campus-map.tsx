'use dom';

/**
 * UniCircle's own campus map, drawn in the app's style from street data. In the browser it renders
 * in place; in the phone app Expo runs it in a web view. The screen decides what to show and where
 * to look; this only draws it.
 */
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { DOMProps } from 'expo/dom';
import { campusMapStyle, mapColors, POI_GROUPS, type MapColors } from '@/lib/map-style';

export type MapBox = [number, number, number, number]; // south, west, north, east
export interface MapPoint {
  lat: number;
  lon: number;
}
export interface CampusMapProps {
  /** Where to look. Bump `n` to move there again. `minZoom` keeps streets readable on a small screen. */
  frame: { box: MapBox; n: number; animate?: boolean; minZoom?: number };
  /** How far the map can be moved: the campus and a little around it. */
  limit: MapBox;
  /** Space taken by cards floating over the map, so nothing important hides behind them. */
  inset: { top: number; bottom: number };
  dark: boolean;
  campus?: (MapPoint & { name: string }) | null;
  place?: (MapPoint & { name: string }) | null;
  me?: (MapPoint & { accuracy: number }) | null;
  /** The walk, as [lon, lat] points. `fromMe` when it starts at the student's own dot. */
  route?: { line: [number, number][]; fromMe: boolean } | null;
  dom?: DOMProps;
}

const bounds = ([s, w, n, e]: MapBox): LngLatBoundsLike => [
  [w, s],
  [e, n],
];

const CSS = `
@keyframes uc-pulse { 0% { transform: scale(1); opacity: .5 } 70%, 100% { transform: scale(3.4); opacity: 0 } }
@keyframes uc-drop { 0% { transform: translateY(-14px) scale(.9); opacity: 0 } 100% { transform: none; opacity: 1 } }
.uc-map .maplibregl-ctrl-attrib { font: 11px/1.4 -apple-system, "SF Pro Text", Inter, "Segoe UI", Roboto, sans-serif; border-radius: 12px; }
.uc-map .maplibregl-ctrl-attrib.maplibregl-compact { min-height: 22px; }
.uc-map .maplibregl-ctrl-attrib-button { width: 22px; height: 22px; }
.uc-map.dark .maplibregl-ctrl-attrib { background: rgba(20,26,44,.9); color: #9CA3C0; }
.uc-map.dark .maplibregl-ctrl-attrib a { color: #C6CBE2; }
.uc-map.dark .maplibregl-ctrl-attrib-button { filter: invert(1) brightness(.85); }
.uc-map .maplibregl-canvas:focus { outline: none; }
`;

function svgPin(fill: string, size = 38) {
  return `<svg width="${size}" height="${size * 1.3}" viewBox="0 0 32 42" style="display:block;filter:drop-shadow(0 3px 5px rgba(10,14,30,.35))"><path d="M16 1C7.7 1 1 7.6 1 15.8 1 26.8 16 41 16 41s15-14.2 15-25.2C31 7.6 24.3 1 16 1z" fill="${fill}" stroke="#fff" stroke-width="2"/><circle cx="16" cy="15.5" r="5.6" fill="#fff"/></svg>`;
}

function placeEl(c: MapColors) {
  const el = document.createElement('div');
  el.innerHTML = `<div style="animation:uc-drop .35s cubic-bezier(.2,.9,.3,1.2) both">${svgPin(c.pin)}</div>`;
  el.setAttribute('aria-label', 'Chosen place');
  return el;
}

function campusEl(c: MapColors, name: string) {
  const el = document.createElement('div');
  el.innerHTML = `<div style="width:32px;height:32px;border-radius:11px;background:${c.campusPin};border:2.5px solid #fff;box-shadow:0 3px 10px rgba(10,14,30,.35);display:flex;align-items:center;justify-content:center;animation:uc-drop .35s ease-out both"><svg width="17" height="17" viewBox="0 0 24 24"><path fill="#fff" d="M12 3 1 9l11 6 9-4.91V17h2V9L12 3zM5.18 12.36v3.27L12 19l6.82-3.37v-3.27L12 15.73l-6.82-3.37z"/></svg></div>`;
  el.setAttribute('aria-label', name);
  return el;
}

function meEl(c: MapColors) {
  const el = document.createElement('div');
  el.style.cssText = 'width:22px;height:22px;position:relative';
  el.innerHTML =
    `<div style="position:absolute;inset:3px;border-radius:50%;background:${c.me};animation:uc-pulse 2.2s ease-out infinite"></div>` +
    `<div style="position:absolute;inset:0;border-radius:50%;background:${c.me};border:3px solid #fff;box-shadow:0 1px 6px rgba(10,14,30,.4)"></div>`;
  el.setAttribute('aria-label', 'You are here');
  return el;
}

function startEl(c: MapColors) {
  const el = document.createElement('div');
  el.innerHTML = `<div style="width:16px;height:16px;border-radius:50%;background:#fff;border:4px solid ${c.route};box-shadow:0 1px 5px rgba(10,14,30,.35)"></div>`;
  return el;
}

/** A small round dot for each kind of place, drawn once per colour. */
function addDot(map: maplibregl.Map, id: string, c: MapColors) {
  if (!id.startsWith('dot-') || map.hasImage(id)) return;
  const group = id.slice(4) as keyof MapColors['dot'];
  const color = c.dot[group] ?? c.dot.other;
  const r = 2; // drawn at twice the size for sharp phones
  const size = 13 * r;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.beginPath();
  g.arc(size / 2, size / 2, 4.6 * r, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 1.6 * r;
  g.strokeStyle = '#ffffff';
  g.stroke();
  map.addImage(id, g.getImageData(0, 0, size, size), { pixelRatio: r });
}

/** A circle polygon around a point, for how sure the phone is of its position. */
function circle(p: MapPoint, metres: number): GeoJSON.Feature {
  const pts: [number, number][] = [];
  const dLat = metres / 111320;
  const dLon = metres / (111320 * Math.cos((p.lat * Math.PI) / 180));
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    pts.push([p.lon + Math.cos(a) * dLon, p.lat + Math.sin(a) * dLat]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [pts] } };
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** The walk and the accuracy circle sit on top of the street data, under the labels' pins. */
function addOverlays(map: maplibregl.Map, c: MapColors) {
  if (!map.getSource('route')) map.addSource('route', { type: 'geojson', data: EMPTY });
  if (!map.getSource('accuracy')) map.addSource('accuracy', { type: 'geojson', data: EMPTY });
  const before = map.getLayer('place') ? 'place' : undefined;
  if (!map.getLayer('accuracy')) map.addLayer({ id: 'accuracy', type: 'fill', source: 'accuracy', paint: { 'fill-color': c.accuracy } }, before);
  if (!map.getLayer('route-case'))
    map.addLayer(
      {
        id: 'route-case',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.routeCase, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 7, 16, 11, 18, 15] },
      },
      before,
    );
  if (!map.getLayer('route'))
    map.addLayer(
      {
        id: 'route',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.route, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 4, 16, 6.5, 18, 9] },
      },
      before,
    );
}

export default function CampusMap(props: CampusMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [ready, setReady] = useState(0); // bumps each time the style (re)loads
  const poiFilter = useRef<unknown>(undefined); // the campus-places layer's own filter, before we add to it
  const c = mapColors(props.dark);

  const padding = () => {
    const { inset } = latest.current;
    return { top: inset.top + 12, bottom: inset.bottom + 12, left: 20, right: 20 };
  };

  /** Show a box in the space left between the cards, close enough to read the streets. */
  const show = (map: maplibregl.Map, f: CampusMapProps['frame'], duration: number) => {
    const pad = padding();
    const el = map.getContainer();
    const w = Math.max(80, el.clientWidth - pad.left - pad.right);
    const h = Math.max(80, el.clientHeight - pad.top - pad.bottom);
    const [s, wst, n, e] = f.box;
    const mx = (lon: number) => (lon + 180) / 360;
    const my = (lat: number) => {
      const r = (lat * Math.PI) / 180;
      return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
    };
    const fit = Math.log2(Math.min(w / (512 * Math.max(1e-9, mx(e) - mx(wst))), h / (512 * Math.max(1e-9, my(s) - my(n)))));
    const zoom = Math.min(18, Math.max(f.minZoom ?? 0, fit));
    map.easeTo({ center: [(wst + e) / 2, (s + n) / 2], zoom, padding: pad, duration });
  };

  // Make the map once.
  useEffect(() => {
    if (!box.current) return;
    const p = latest.current;
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    const map = new maplibregl.Map({
      container: box.current,
      style: campusMapStyle(p.dark),
      center: [(p.frame.box[1] + p.frame.box[3]) / 2, (p.frame.box[0] + p.frame.box[2]) / 2],
      zoom: p.frame.minZoom ?? 15,
      maxBounds: bounds(p.limit),
      minZoom: 12,
      maxZoom: 19,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      attributionControl: false,
      fadeDuration: 120,
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');
    // The map credit starts folded into its small ⓘ button, so it doesn't sit over the map.
    const fold = () => {
      const a = box.current?.querySelector('.maplibregl-ctrl-attrib');
      a?.classList.remove('maplibregl-compact-show');
      a?.removeAttribute('open');
    };
    map.once('load', fold);
    map.once('idle', fold);
    show(map, p.frame, 0);
    map.on('styleimagemissing', (e) => addDot(map, e.id, mapColors(latest.current.dark)));
    map.on('style.load', () => {
      poiFilter.current = undefined;
      const cc = mapColors(latest.current.dark);
      for (const g of Object.keys(POI_GROUPS)) addDot(map, `dot-${g}`, cc);
      addOverlays(map, cc);
      setReady((n) => n + 1);
    });
    mapRef.current = map;
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(box.current);
    return () => {
      resize.disconnect();
      map.remove();
      style.remove();
      mapRef.current = null;
    };
  }, []);

  // Light or dark: redraw the map in the other palette.
  const firstStyle = useRef(true);
  useEffect(() => {
    if (firstStyle.current) {
      firstStyle.current = false;
      return;
    }
    mapRef.current?.setStyle(campusMapStyle(props.dark), { diff: false });
  }, [props.dark]);

  // Where to look.
  const lastFrame = useRef(props.frame.n);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || lastFrame.current === props.frame.n) return;
    lastFrame.current = props.frame.n;
    show(map, props.frame, props.frame.animate === false ? 0 : 700);
  }, [props.frame.n]);

  // Cards over the map changed size: keep the same view clear of them.
  const insetKey = `${props.inset.top}|${props.inset.bottom}`;
  const firstInset = useRef(true);
  useEffect(() => {
    if (firstInset.current) {
      firstInset.current = false;
      return;
    }
    if (mapRef.current) show(mapRef.current, latest.current.frame, 250);
  }, [insetKey]);

  useEffect(() => {
    mapRef.current?.setMaxBounds(bounds(props.limit));
  }, [props.limit.join(',')]);

  // Pins.
  const markers = useRef<Record<string, maplibregl.Marker>>({});
  const markerKeys = useRef<Record<string, string>>({});
  const marker = (key: string, make: (() => HTMLElement) | null, at: MapPoint | null | undefined, anchor: 'center' | 'bottom' = 'center') => {
    const map = mapRef.current;
    const m = markers.current[key];
    if (!map || !at || !make) {
      m?.remove();
      delete markers.current[key];
      return;
    }
    if (m && markerKeys.current[key] === anchor + c.pin) {
      m.setLngLat([at.lon, at.lat]);
      return;
    }
    m?.remove();
    markers.current[key] = new maplibregl.Marker({ element: make(), anchor }).setLngLat([at.lon, at.lat]).addTo(map);
    markerKeys.current[key] = anchor + c.pin;
  };

  const { campus, place, me, route } = props;

  // While the campus pin is showing, the map's own label for the university would sit under it.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer('poi-campus')) return;
    poiFilter.current ??= map.getFilter('poi-campus');
    const base = poiFilter.current as maplibregl.ExpressionSpecification;
    const name = campus && !place ? campus.name : '';
    const notCampus: maplibregl.ExpressionSpecification = ['!', ['any', ['in', name, ['get', 'name']], ['in', ['get', 'name'], name]]];
    map.setFilter('poi-campus', name ? ['all', base, notCampus] : base);
  }, [ready, campus?.name, !!place]);
  useEffect(() => {
    markers.current.campus?.remove();
    delete markers.current.campus;
    if (campus && !place) marker('campus', () => campusEl(c, campus.name), campus);
  }, [ready, campus?.lat, campus?.lon, campus?.name, !!place, props.dark]);

  useEffect(() => {
    markers.current.place?.remove();
    delete markers.current.place;
    if (place) marker('place', () => placeEl(c), place, 'bottom');
  }, [ready, place?.lat, place?.lon, props.dark]);

  useEffect(() => {
    if (!me) marker('me', null, null);
    else marker('me', () => meEl(c), me);
  }, [ready, me?.lat, me?.lon, props.dark]);

  useEffect(() => {
    markers.current.start?.remove();
    delete markers.current.start;
    if (route && !route.fromMe && route.line.length) {
      const [lon, lat] = route.line[0];
      marker('start', () => startEl(c), { lat, lon });
    }
  }, [ready, route?.line[0]?.[0], route?.line[0]?.[1], route?.fromMe, props.dark]);

  // The walk and the accuracy circle.
  useEffect(() => {
    const src = mapRef.current?.getSource('route') as GeoJSONSource | undefined;
    src?.setData(route ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.line } } : EMPTY);
  }, [ready, route]);

  useEffect(() => {
    const src = mapRef.current?.getSource('accuracy') as GeoJSONSource | undefined;
    src?.setData(me && me.accuracy > 15 && me.accuracy < 400 ? circle(me, me.accuracy) : EMPTY);
  }, [ready, me?.lat, me?.lon, me?.accuracy]);

  return <div ref={box} className={`uc-map${props.dark ? ' dark' : ''}`} style={{ position: 'absolute', inset: 0, background: c.land, isolation: 'isolate' }} />;
}
