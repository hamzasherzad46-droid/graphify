import type { PlaceDto, VenueDto } from '@undo/shared';

/** What a venue is for: a blind date's vibe, or a Right Now intent. */
export type VenueVibe = 'coffee' | 'drinks' | 'food' | 'culture' | 'walk' | 'casual';

/**
 * Finding places: an area by name (for a blind date or a group plan) and public venues near a point
 * (for a first meet). OpenStreetMap in production code (osm.ts); a stand-in in tests.
 */
export interface PlacesProvider {
  /** Area search is available. */
  readonly search: boolean;
  /** Venue suggestions are available. */
  readonly venues: boolean;
  /** Areas matching a name, best first, optionally within one country (ISO 3166-1 alpha-2). */
  searchAreas(query: string, countryCode: string | null): Promise<PlaceDto[]>;
  /**
   * Named public places for `vibe` near a point, nearest first. `onFallback` hears why the main
   * venue service failed when a backup service answered instead, so the failure can be logged.
   */
  venuesNear(lat: number, lng: number, vibe: VenueVibe, onFallback?: (why: string) => void): Promise<VenueDto[]>;
}

/** The service didn't answer, or answered with something unusable. */
export class PlacesUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlacesUnavailableError';
  }
}
