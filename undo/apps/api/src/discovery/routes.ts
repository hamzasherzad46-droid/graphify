import type { FastifyInstance } from 'fastify';
import { DiscoveryQuery, type DiscoveryCardDto, type DiscoveryMode } from '@undo/shared';
import type { Config } from '../config';
import type { AppDeps } from '../context';
import { parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { loadPersonCards } from '../people';
import { candidateFilters, loadViewer, pickCandidates } from './candidates';
import { premiumTier } from '../premium/service';

export const DISCOVERY_EXPLANATIONS: Record<DiscoveryMode, string> = {
  compatibility:
    'Compatibility shows people who match your filters and whose filters you match, and who share at least one of your intent tags (relationship, casual, friends). They are ordered by shared interests, shared languages, shared intent tags, distance and recent activity. We never rate looks, and nobody can pay to be shown higher.',
  random:
    'Random shows people who match your filters and whose filters you match, and who share at least one of your intent tags, in a genuinely random order. No ranking signals are used.',
};

/** Added to every explanation while the private discovery range is switched on. */
export const RANGE_NOTE =
  ' You see people within your private discovery range, plus everyone new in their first two weeks. “How discovery works” explains it.';

export function discoveryExplanation(mode: DiscoveryMode, config: Config): string {
  return DISCOVERY_EXPLANATIONS[mode] + (config.discoveryRange.enabled ? RANGE_NOTE : '');
}

export function registerDiscoveryRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;

  app.get('/v1/discovery', { preHandler: guards.onboarded }, async (req) => {
    const auth = authOf(req);
    // Limits deck refreshes; together with location snapping this blocks trilateration and scraping.
    await limiter.hit('discovery', auth.userId, 120, 3600);
    const { mode, limit } = parse(DiscoveryQuery, req.query);

    const viewer = await loadViewer(pool, auth.userId);
    const tier = config.discoveryRange.enabled ? await premiumTier(pool, auth.userId) : null;
    const picked = await pickCandidates(pool, auth.userId, viewer, mode, limit, candidateFilters(config, tier));

    const cards = await loadPersonCards(pool, config, auth.userId, picked.map((p) => p.id));
    const result: DiscoveryCardDto[] = [];
    for (const p of picked) {
      const card = cards.get(p.id);
      if (card) result.push({ ...card, reasons: p.reasons, sharedInterests: p.sharedInterests });
    }
    return { mode, explanation: discoveryExplanation(mode, config), cards: result };
  });
}
