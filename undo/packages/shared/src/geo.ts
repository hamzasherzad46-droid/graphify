/**
 * Location privacy helpers.
 *
 * Coordinates are snapped to a 0.01° grid (about 1.1 km north–south) before they are stored,
 * and displayed distances are rounded to whole kilometres with a floor of 1 km. Together with
 * rate limits on location updates and discovery, this defeats trilateration: an attacker who
 * moves their own position cannot resolve anyone's location more precisely than the grid.
 */
export const GRID_DEGREES = 0.01;

export function snapCoordinate(value: number): number {
  return Math.round(value / GRID_DEGREES) * GRID_DEGREES;
}

export function snapLocation(lat: number, lng: number): { lat: number; lng: number } {
  // Round to 2 dp after snapping to avoid binary floating-point tails like 51.510000000000005.
  return {
    lat: Number(snapCoordinate(lat).toFixed(2)),
    lng: Number(snapCoordinate(lng).toFixed(2)),
  };
}

const EARTH_RADIUS_KM = 6371.0088;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Distance shown to users: whole kilometres, never less than 1. */
export function displayDistanceKm(km: number): number {
  return Math.max(1, Math.round(km));
}
