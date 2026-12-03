import type { FastifyInstance } from 'fastify';
import { DiscoveryQuery, type DiscoveryCardDto, type DiscoveryMode, type Intent, type RelationshipGoal } from '@undo/shared';
import type { AppDeps } from '../context';
import { parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { loadPersonCards } from '../people';
import { eligibleCandidatesSql } from './eligibility';
import { scoreCandidate } from './scoring';

export const DISCOVERY_EXPLANATIONS: Record<DiscoveryMode, string> = {
  compatibility:
    'Compatibility shows people who match your filters and whose filters you match. They are ordered by shared interests, shared languages, matching relationship goals, distance and recent activity. We never rate looks, and nobody can pay to be shown higher.',
  random:
    'Random shows people who match your filters and whose filters you match, in a genuinely random order. No ranking signals are used.',
};

const COMPATIBILITY_POOL = 200;

interface CandidateRow {
  id: string;
  last_active_at: Date;
  intent: Intent;
  relationship_goal: RelationshipGoal | null;
  languages: string[];
  interests: string[];
  km: number | null;
  their_max_distance_km: number;
}

export function registerDiscoveryRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;

  app.get('/v1/discovery', { preHandler: guards.onboarded }, async (req) => {
    const auth = authOf(req);
    // Limits deck refreshes; together with location snapping this blocks trilateration and scraping.
    await limiter.hit('discovery', auth.userId, 120, 3600);
    const { mode, limit } = parse(DiscoveryQuery, req.query);

    const meRow = await pool.query<{
      intent: Intent;
      relationship_goal: RelationshipGoal | null;
      languages: string[];
      interests: string[];
      max_distance_km: number;
    }>(
      `select p.intent, p.relationship_goal, p.languages, p.interests, d.max_distance_km
         from profiles p join discovery_preferences d on d.user_id = p.user_id where p.user_id = $1`,
      [auth.userId],
    );
    const me = meRow.rows[0]!;

    let picked: Array<{ id: string; reasons: string[]; sharedInterests: string[] }>;
    if (mode === 'random') {
      const { rows } = await pool.query<CandidateRow>(
        `${eligibleCandidatesSql({ excludeMySwipes: true })} order by random() limit $2`,
        [auth.userId, limit],
      );
      const mine = new Set(me.interests);
      picked = rows.map((r) => ({
        id: r.id,
        reasons: ['Picked at random from people who match your filters'],
        sharedInterests: r.interests.filter((i) => mine.has(i)),
      }));
    } else {
      const { rows } = await pool.query<CandidateRow>(
        `${eligibleCandidatesSql({ excludeMySwipes: true })} order by c.last_active_at desc limit $2`,
        [auth.userId, COMPATIBILITY_POOL],
      );
      const subject = {
        intent: me.intent,
        relationshipGoal: me.relationship_goal,
        languages: me.languages,
        interests: me.interests,
      };
      picked = rows
        .map((r) => ({
          id: r.id,
          ...scoreCandidate(subject, {
            intent: r.intent,
            relationshipGoal: r.relationship_goal,
            languages: r.languages,
            interests: r.interests,
            km: r.km,
            maxDistanceKm: Math.min(me.max_distance_km, r.their_max_distance_km),
            lastActiveAt: r.last_active_at,
          }),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    }

    const cards = await loadPersonCards(pool, config, auth.userId, picked.map((p) => p.id));
    const result: DiscoveryCardDto[] = [];
    for (const p of picked) {
      const card = cards.get(p.id);
      if (card) result.push({ ...card, reasons: p.reasons, sharedInterests: p.sharedInterests });
    }
    return { mode, explanation: DISCOVERY_EXPLANATIONS[mode], cards: result };
  });
}
