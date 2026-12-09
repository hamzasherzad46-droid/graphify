import type { DiscoveryMode, Intent, PremiumTier, RelationshipGoal } from '@undo/shared';
import type { Config } from '../config';
import type { Queryable } from '../db';
import { eligibleCandidatesSql } from './eligibility';
import { discoveryRangeSql } from './range';
import { scoreCandidate } from './scoring';

/** How many recently active people compatibility mode ranks before taking the best. */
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

export interface Viewer {
  intent: Intent;
  relationshipGoal: RelationshipGoal | null;
  languages: string[];
  interests: string[];
  maxDistanceKm: number;
}

export interface PickedCandidate {
  id: string;
  /** Compatibility score (0 in random mode, where no ranking is used). */
  score: number;
  reasons: string[];
  sharedInterests: string[];
  interests: string[];
}

/** Which gated filters this deployment applies (docs/10-roadmap.md §10.5). */
export interface CandidateFilters {
  discoveryRange: boolean;
  sensitiveFilters: boolean;
  /** The viewer's paid tier, which widens the discovery range (when it is switched on). */
  tier: PremiumTier | null;
}

export function candidateFilters(config: Config, tier: PremiumTier | null): CandidateFilters {
  return { discoveryRange: config.discoveryRange.enabled, sensitiveFilters: config.sensitive.enabled, tier };
}

export async function loadViewer(db: Queryable, userId: string): Promise<Viewer> {
  const { rows } = await db.query<{
    intent: Intent;
    relationship_goal: RelationshipGoal | null;
    languages: string[];
    interests: string[];
    max_distance_km: number;
  }>(
    `select p.intent, p.relationship_goal, p.languages, p.interests, d.max_distance_km
       from profiles p join discovery_preferences d on d.user_id = p.user_id where p.user_id = $1`,
    [userId],
  );
  const r = rows[0]!;
  return {
    intent: r.intent,
    relationshipGoal: r.relationship_goal,
    languages: r.languages,
    interests: r.interests,
    maxDistanceKm: r.max_distance_km,
  };
}

/**
 * People this viewer could be shown now, excluding anyone they already liked, matched or
 * recently passed on. Random mode draws uniformly from everyone who passes both people's filters;
 * compatibility mode ranks the most recently active pool and returns the best fits first.
 */
export async function pickCandidates(
  db: Queryable,
  viewerId: string,
  viewer: Viewer,
  mode: DiscoveryMode,
  limit: number,
  filters: CandidateFilters,
): Promise<PickedCandidate[]> {
  const eligible = eligibleCandidatesSql({
    excludeMySwipes: true,
    sensitiveFilters: filters.sensitiveFilters,
    extraWhere: filters.discoveryRange ? discoveryRangeSql(filters.tier) : '',
  });
  if (mode === 'random') {
    const { rows } = await db.query<CandidateRow>(
      `${eligible} order by random() limit $2`,
      [viewerId, limit],
    );
    const mine = new Set(viewer.interests);
    return rows.map((r) => ({
      id: r.id,
      score: 0,
      reasons: ['Picked at random from people who match your filters'],
      sharedInterests: r.interests.filter((i) => mine.has(i)),
      interests: r.interests,
    }));
  }
  const { rows } = await db.query<CandidateRow>(
    `${eligible} order by c.last_active_at desc limit $2`,
    [viewerId, COMPATIBILITY_POOL],
  );
  return rows
    .map((r) => ({
      id: r.id,
      interests: r.interests,
      ...scoreCandidate(viewer, {
        intent: r.intent,
        relationshipGoal: r.relationship_goal,
        languages: r.languages,
        interests: r.interests,
        km: r.km,
        maxDistanceKm: Math.min(viewer.maxDistanceKm, r.their_max_distance_km),
        lastActiveAt: r.last_active_at,
      }),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
