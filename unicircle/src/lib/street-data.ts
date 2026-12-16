/**
 * Where the map's street data comes from: OpenStreetMap, cut into vector tiles by OpenFreeMap
 * (free, no key). UniCircle draws the map and works out walking routes from it itself.
 */
export const STREET_DATA = 'https://tiles.openfreemap.org/planet';
export const MAP_FONTS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const MAP_CREDIT =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
