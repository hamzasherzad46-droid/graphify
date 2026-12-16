/**
 * UniCircle's own map design, light and dark: calm land, lavender campus grounds, clear footpaths,
 * and only the places a student looks for (libraries, cafés, food, stations, shops).
 * Pure data, so it works in the browser map and in the phone app's map view alike.
 */
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { MAP_CREDIT, MAP_FONTS, STREET_DATA } from './street-data';

const LIGHT = {
  land: '#F2F1EC',
  green: '#DCEBD2',
  wood: '#D1E4C6',
  pitch: '#D3E7C9',
  campus: '#E8E4FA',
  campusLine: '#B4A8F0',
  school: '#EEEBF5',
  hospital: '#F6E8EB',
  water: '#C5DBF2',
  waterLine: '#A6C4E8',
  building: '#E1DED5',
  buildingLine: '#D0CABD',
  paved: '#EAE7E0',
  road: '#FFFFFF',
  roadCase: '#D9D4C9',
  major: '#FFFFFF',
  majorCase: '#CCC5B6',
  motorway: '#FAEED3',
  motorwayCase: '#DCC8A0',
  path: '#A59E8F',
  rail: '#BDB7AC',
  roadLabel: '#5A576E',
  halo: '#F2F1EC',
  poiText: '#3D3958',
  placeText: '#8A86A0',
  eduText: '#5B4FB3',
  waterText: '#5A82B5',
  dot: {
    edu: '#6E5CF0',
    food: '#E08A3C',
    shop: '#3A86C8',
    transport: '#3D5BFF',
    health: '#D9485F',
    green: '#2E9E78',
    other: '#8A86A0',
  },
  route: '#3D5BFF',
  routeCase: '#FFFFFF',
  me: '#2F6BFF',
  pin: '#3D5BFF',
  campusPin: '#5B4FB3',
  accuracy: 'rgba(47,107,255,0.12)',
};

const DARK: typeof LIGHT = {
  land: '#0E1324',
  green: '#10241E',
  wood: '#0F271D',
  pitch: '#11291F',
  campus: '#1D1A45',
  campusLine: '#5045A8',
  school: '#171A33',
  hospital: '#24172A',
  water: '#0C2340',
  waterLine: '#17375F',
  building: '#1E2640',
  buildingLine: '#2C3553',
  paved: '#182038',
  road: '#2D3960',
  roadCase: '#0A0E1B',
  major: '#3A4880',
  majorCase: '#0A0E1B',
  motorway: '#3B4070',
  motorwayCase: '#0A0E1B',
  path: '#6A76A6',
  rail: '#353D5E',
  roadLabel: '#9BA3C3',
  halo: '#0E1324',
  poiText: '#C6CBE2',
  placeText: '#5F6890',
  eduText: '#B4A9FF',
  waterText: '#5D86C0',
  dot: {
    edu: '#9A8CFF',
    food: '#F0A25A',
    shop: '#5AA6E6',
    transport: '#6F87FF',
    health: '#F06A7E',
    green: '#45C095',
    other: '#7F87A9',
  },
  route: '#6F87FF',
  routeCase: '#0B0F1C',
  me: '#4F8BFF',
  pin: '#6F87FF',
  campusPin: '#9A8CFF',
  accuracy: 'rgba(79,139,255,0.16)',
};

export type MapColors = typeof LIGHT;
export const mapColors = (dark: boolean): MapColors => (dark ? DARK : LIGHT);

const SRC = 'streets';
const REGULAR = ['Noto Sans Regular'];
const BOLD = ['Noto Sans Bold'];
const ITALIC = ['Noto Sans Italic'];

/** Width that grows smoothly with zoom: pairs of [zoom, pixels]. */
const grow = (...stops: [number, number][]): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.6], ['zoom'], ...stops.flat()] as ExpressionSpecification;
const isLine: ExpressionSpecification = ['==', ['geometry-type'], 'LineString'];
const isArea: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
const cls = (...names: string[]): ExpressionSpecification => ['match', ['get', 'class'], names, true, false];
const sub = (...names: string[]): ExpressionSpecification => ['match', ['get', 'subclass'], names, true, false];
const notTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];

/** Which colour of dot a place gets. */
export const POI_GROUPS: Record<keyof MapColors['dot'], string[]> = {
  edu: ['college', 'school', 'library'],
  food: ['cafe', 'restaurant', 'fast_food', 'bar', 'beer', 'ice_cream', 'bakery', 'pub'],
  shop: ['shop', 'grocery', 'clothing_store', 'alcohol_shop', 'convenience', 'books', 'mobile_phone'],
  transport: ['railway', 'bus', 'tram', 'bicycle_rental', 'ferry_terminal'],
  health: ['hospital', 'pharmacy', 'doctors', 'dentist'],
  green: ['park', 'swimming', 'stadium', 'sports_centre', 'fitness', 'pitch'],
  other: [],
};
const dotImage: ExpressionSpecification = [
  'match',
  ['get', 'class'],
  ...(Object.entries(POI_GROUPS) as [string, string[]][]).filter(([, l]) => l.length).flatMap(([g, l]) => [l, `dot-${g}`]),
  'dot-other',
] as unknown as ExpressionSpecification;
const placeName: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name']];

function road(id: string, classes: string[], c: MapColors, fill: string, casing: string, width: ExpressionSpecification, caseWidth: ExpressionSpecification, minzoom = 12): LayerSpecification[] {
  const filter: ExpressionSpecification = ['all', isLine, cls(...classes)];
  const opacity: ExpressionSpecification = ['case', notTunnel, 1, 0.45];
  return [
    { id: `${id}-case`, type: 'line', source: SRC, 'source-layer': 'transportation', minzoom, filter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': casing, 'line-width': caseWidth, 'line-opacity': opacity } },
    { id, type: 'line', source: SRC, 'source-layer': 'transportation', minzoom, filter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': fill, 'line-width': width, 'line-opacity': opacity } },
  ];
}

export function campusMapStyle(dark: boolean): StyleSpecification {
  const c = mapColors(dark);
  const layers: LayerSpecification[] = [
    { id: 'land', type: 'background', paint: { 'background-color': c.land } },
    { id: 'green', type: 'fill', source: SRC, 'source-layer': 'landcover', filter: cls('grass', 'farmland'), paint: { 'fill-color': c.green } },
    { id: 'wood', type: 'fill', source: SRC, 'source-layer': 'landcover', filter: cls('wood', 'forest'), paint: { 'fill-color': c.wood } },
    { id: 'park', type: 'fill', source: SRC, 'source-layer': 'park', paint: { 'fill-color': c.green } },
    { id: 'pitch', type: 'fill', source: SRC, 'source-layer': 'landuse', filter: cls('pitch', 'playground', 'stadium', 'cemetery'), paint: { 'fill-color': c.pitch } },
    { id: 'school', type: 'fill', source: SRC, 'source-layer': 'landuse', filter: cls('school', 'kindergarten'), paint: { 'fill-color': c.school } },
    { id: 'hospital', type: 'fill', source: SRC, 'source-layer': 'landuse', filter: cls('hospital'), paint: { 'fill-color': c.hospital } },
    { id: 'campus', type: 'fill', source: SRC, 'source-layer': 'landuse', filter: cls('university', 'college'), paint: { 'fill-color': c.campus } },
    { id: 'water', type: 'fill', source: SRC, 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': c.water } },
    { id: 'waterway', type: 'line', source: SRC, 'source-layer': 'waterway', filter: notTunnel, paint: { 'line-color': c.waterLine, 'line-width': grow([12, 0.6], [16, 2.5], [18, 5]) } },
    { id: 'paved', type: 'fill', source: SRC, 'source-layer': 'transportation', filter: ['all', isArea, cls('path', 'pedestrian', 'bridge', 'pier')], paint: { 'fill-color': c.paved } },
    {
      id: 'building',
      type: 'fill',
      source: SRC,
      'source-layer': 'building',
      minzoom: 13,
      paint: { 'fill-color': c.building, 'fill-outline-color': c.buildingLine, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1] },
    },
    { id: 'campus-edge', type: 'line', source: SRC, 'source-layer': 'landuse', filter: cls('university', 'college'), paint: { 'line-color': c.campusLine, 'line-width': grow([13, 0.8], [17, 1.6]), 'line-dasharray': [3, 2] } },
    {
      id: 'rail',
      type: 'line',
      source: SRC,
      'source-layer': 'transportation',
      filter: ['all', isLine, cls('rail', 'transit'), notTunnel],
      paint: { 'line-color': c.rail, 'line-width': grow([12, 0.8], [16, 2], [18, 3]), 'line-dasharray': [3, 2] },
    },
    {
      id: 'path',
      type: 'line',
      source: SRC,
      'source-layer': 'transportation',
      minzoom: 14,
      filter: ['all', isLine, cls('path', 'pedestrian', 'track', 'pier'), notTunnel],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': c.path, 'line-width': grow([14, 0.8], [16, 1.4], [18, 2.6]), 'line-dasharray': [2, 1.6], 'line-opacity': ['case', sub('steps'), 1, 0.85] },
    },
    ...road('minor', ['minor', 'service'], c, c.road, c.roadCase, grow([13, 0.6], [14, 1.6], [16, 5], [18, 12]), grow([13, 1.2], [14, 2.6], [16, 6.8], [18, 14.5]), 13),
    ...road('mid', ['tertiary', 'secondary', 'primary'], c, c.major, c.majorCase, grow([12, 1], [14, 3], [16, 8], [18, 17]), grow([12, 1.8], [14, 4.4], [16, 10], [18, 20])),
    ...road('fast', ['trunk', 'motorway'], c, c.motorway, c.motorwayCase, grow([12, 1.5], [14, 4], [16, 10], [18, 21]), grow([12, 2.5], [14, 5.6], [16, 12.2], [18, 24])),

    // Labels: neighbourhoods, water, streets, then places.
    {
      id: 'place',
      type: 'symbol',
      source: SRC,
      'source-layer': 'place',
      maxzoom: 16.5,
      filter: cls('suburb', 'quarter', 'neighbourhood'),
      layout: { 'text-field': placeName, 'text-font': BOLD, 'text-size': grow([12, 10], [16, 12]), 'text-transform': 'uppercase', 'text-letter-spacing': 0.12, 'text-max-width': 8 },
      paint: { 'text-color': c.placeText, 'text-halo-color': c.halo, 'text-halo-width': 1.2 },
    },
    {
      id: 'water-name',
      type: 'symbol',
      source: SRC,
      'source-layer': 'water_name',
      minzoom: 14,
      layout: { 'text-field': placeName, 'text-font': ITALIC, 'text-size': 12 },
      paint: { 'text-color': c.waterText, 'text-halo-color': c.halo, 'text-halo-width': 1.2 },
    },
    {
      id: 'street-name',
      type: 'symbol',
      source: SRC,
      'source-layer': 'transportation_name',
      minzoom: 14,
      filter: cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'),
      layout: { 'symbol-placement': 'line', 'text-field': placeName, 'text-font': REGULAR, 'text-size': grow([14, 10], [17, 13]), 'text-max-angle': 30, 'symbol-spacing': 280, 'text-padding': 6 },
      paint: { 'text-color': c.roadLabel, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
    },
    {
      id: 'path-name',
      type: 'symbol',
      source: SRC,
      'source-layer': 'transportation_name',
      minzoom: 16.5,
      filter: cls('path', 'pedestrian'),
      layout: { 'symbol-placement': 'line', 'text-field': placeName, 'text-font': ITALIC, 'text-size': 11, 'text-max-angle': 30, 'symbol-spacing': 280 },
      paint: { 'text-color': c.roadLabel, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
    },
    // The university itself and its libraries come first and stay longest.
    {
      id: 'poi-campus',
      type: 'symbol',
      source: SRC,
      'source-layer': 'poi',
      minzoom: 14,
      filter: ['all', cls('college', 'library'), ['<=', ['get', 'rank'], 12]],
      layout: {
        'icon-image': dotImage,
        'text-field': placeName,
        'text-font': BOLD,
        'text-size': grow([14, 11], [17, 13]),
        'text-anchor': 'left',
        'text-offset': [0.8, 0],
        'text-justify': 'left',
        'text-max-width': 9,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: { 'text-color': c.eduText, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
    },
    {
      id: 'poi',
      type: 'symbol',
      source: SRC,
      'source-layer': 'poi',
      minzoom: 15.5,
      filter: ['all', ['!', cls('college', 'library', 'entrance', 'car', 'fuel', 'parking', 'bicycle_parking')], ['!', sub('bus_stop', 'parcel_locker', 'vending_machine', 'waste_basket', 'bench')]],
      layout: {
        'icon-image': dotImage,
        'text-field': placeName,
        'text-font': REGULAR,
        'text-size': grow([15.5, 11], [18, 12.5]),
        'text-anchor': 'left',
        'text-offset': [0.8, 0],
        'text-justify': 'left',
        'text-max-width': 8,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: { 'text-color': c.poiText, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
    },
    {
      id: 'poi-stops',
      type: 'symbol',
      source: SRC,
      'source-layer': 'poi',
      minzoom: 17.5,
      filter: sub('bus_stop'),
      layout: { 'icon-image': 'dot-transport', 'text-field': placeName, 'text-font': REGULAR, 'text-size': 11, 'text-anchor': 'left', 'text-offset': [0.8, 0], 'text-max-width': 8 },
      paint: { 'text-color': c.poiText, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
    },
  ];
  return {
    version: 8,
    name: dark ? 'UniCircle dark' : 'UniCircle light',
    glyphs: MAP_FONTS,
    sources: { [SRC]: { type: 'vector', url: STREET_DATA, attribution: MAP_CREDIT } },
    layers,
  };
}
