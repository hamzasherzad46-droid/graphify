import type { FastifyInstance } from 'fastify';
import { OSM_ATTRIBUTION, PlaceSearchQuery, type PlaceSearchDto } from '@undo/shared';
import type { AppDeps } from '../context';
import { HttpError, notFound } from '../errors';
import { parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { PlacesUnavailableError } from './provider';

export const PLACES_UNAVAILABLE_MESSAGE = 'Place search isn’t answering right now. Try again in a minute.';

/**
 * Finding an area by name, for a blind date or a group plan. Only when the person taps Search
 * (never as they type), and only the area's name is sent: never anything about the person.
 */
export function registerPlacesRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, limiter } = deps;

  app.get('/v1/places', { preHandler: guards.onboarded }, async (req): Promise<PlaceSearchDto> => {
    const auth = authOf(req);
    if (!deps.places?.search) throw notFound('Place search isn’t available on this copy of UNDO.');
    await limiter.hit('place-search-hour', auth.userId, 30, 3600);
    await limiter.hit('place-search-day', auth.userId, 100, 86_400);
    const { q } = parse(PlaceSearchQuery, req.query);
    const me = await pool.query<{ country_code: string }>(`select country_code from profiles where user_id = $1`, [auth.userId]);
    try {
      const places = await deps.places.searchAreas(q, me.rows[0]?.country_code ?? null);
      return { places, attribution: OSM_ATTRIBUTION };
    } catch (err) {
      if (err instanceof PlacesUnavailableError) {
        req.log.warn({ err: err.message }, 'place search failed');
        throw new HttpError(503, 'places_unavailable', PLACES_UNAVAILABLE_MESSAGE);
      }
      throw err;
    }
  });
}
