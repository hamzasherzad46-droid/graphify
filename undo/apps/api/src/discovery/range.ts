import type { PremiumTier } from '@undo/shared';
import type { Config } from '../config';
import type { Pool, Queryable } from '../db';
import { withTransaction } from '../db';

/**
 * Private discovery range (docs/01-product-analysis.md, "Premium discovery tiers").
 *
 * Each person gets a band from 1 to 10, estimated from how people who decided on their profile
 * in the last 90 days chose, compared with how those same people choose in general. A like from
 * someone who likes almost everyone tells us little; a like from someone selective tells us more.
 * The estimate is pulled towards the population median, so a few decisions cannot move anyone far,
 * and new profiles start in the middle band and are shown to every band for their first two weeks.
 *
 * Inputs are likes and passes only: never photos, appearance, ethnicity, skin tone, messages or
 * payments. Bands are never shown to other people or as a number in the product, and are included
 * in the person's data export.
 */
export const RANGE = {
  /** Decisions older than this are forgotten, so bands can change. */
  windowDays: 90,
  /** Decisions needed before someone has a band of their own (until then: the middle band). */
  minImpressions: 20,
  /** New profiles are shown to every band for this long. */
  explorationDays: 14,
  /** Share of the band just above yours that you see (stable per person, per day). */
  abovePercent: 10,
  /** Strength of the pull towards the median, in "expected likes". */
  priorStrength: 5,
  middleBand: 5,
  /** With UNDO+: every band up to this many above yours (docs/01-product-analysis.md). UNDUX: every band. */
  premiumBandsAbove: 2,
} as const;

export interface DecisionStats {
  userId: string;
  impressions: number;
  likes: number;
  expectedLikes: number;
}

export interface BandResult extends DecisionStats {
  score: number | null;
  band: number;
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

/**
 * Turns decision counts into bands. Bands are tenths of the score order among people with enough
 * history, and only once at least `minPopulation` people have it; before that everyone stays in
 * the middle band, because a band among a handful of people would mean nothing.
 */
export function assignBands(stats: DecisionStats[], minPopulation: number): BandResult[] {
  const established = stats.filter((s) => s.impressions >= RANGE.minImpressions && s.expectedLikes > 0);
  const prior = established.length ? median(established.map((s) => s.likes / s.expectedLikes)) : 1;
  const k = RANGE.priorStrength;
  const scored = new Map<string, number>();
  for (const s of established) scored.set(s.userId, (s.likes + k * prior) / (s.expectedLikes + k));

  const bands = new Map<string, number>();
  if (established.length >= minPopulation) {
    const order = [...scored.entries()].sort((a, b) => a[1] - b[1]);
    const n = order.length;
    let firstOfTie = 0;
    order.forEach(([userId, score], i) => {
      if (i > 0 && score !== order[i - 1]![1]) firstOfTie = i;
      // Equal scores share a band: the one the first of them falls in.
      bands.set(userId, Math.min(10, Math.floor((10 * firstOfTie) / n) + 1));
    });
  }

  return stats.map((s) => ({
    ...s,
    score: scored.get(s.userId) ?? null,
    band: bands.get(s.userId) ?? RANGE.middleBand,
  }));
}

export async function loadDecisionStats(db: Queryable): Promise<DecisionStats[]> {
  // Each decider's own like rate is smoothed (two imaginary likes and two passes), so someone
  // with one like and no passes is not treated as liking everyone.
  const { rows } = await db.query<{ user_id: string; impressions: number; likes: number; expected: number }>(
    `with recent as (
       select actor_id, target_id, action <> 'pass' as liked
         from swipes where created_at > now() - make_interval(days => $1)
     ), deciders as (
       select actor_id, (count(*) filter (where liked) + 2.0) / (count(*) + 4.0) as like_rate
         from recent group by actor_id
     )
     select r.target_id as user_id, count(*)::int as impressions,
            count(*) filter (where r.liked)::int as likes, sum(d.like_rate)::float8 as expected
       from recent r
       join deciders d on d.actor_id = r.actor_id
       join users u on u.id = r.target_id and u.status = 'active'
      group by r.target_id`,
    [RANGE.windowDays],
  );
  return rows.map((r) => ({ userId: r.user_id, impressions: r.impressions, likes: r.likes, expectedLikes: r.expected }));
}

/** Recalculates every band. Returns how many people have a band of their own. */
export async function recomputeBands(pool: Pool, minPopulation: number): Promise<{ ran: boolean; banded: number }> {
  return withTransaction(pool, async (db) => {
    // One run at a time across all server instances; a run already in progress is enough.
    const lock = await db.query<{ ok: boolean }>(`select pg_try_advisory_xact_lock(hashtext('undo:discovery-range')) as ok`);
    if (!lock.rows[0]?.ok) return { ran: false, banded: 0 };

    const results = assignBands(await loadDecisionStats(db), minPopulation);
    await db.query(`delete from discovery_stats where not (user_id = any($1::uuid[]))`, [results.map((r) => r.userId)]);
    if (results.length) {
      await db.query(
        `insert into discovery_stats (user_id, impressions, likes, expected_likes, score, band, updated_at)
         select u, i, l, e, s, b, now()
           from unnest($1::uuid[], $2::int[], $3::int[], $4::real[], $5::real[], $6::smallint[]) as t(u, i, l, e, s, b)
         on conflict (user_id) do update set impressions = excluded.impressions, likes = excluded.likes,
           expected_likes = excluded.expected_likes, score = excluded.score, band = excluded.band, updated_at = now()`,
        [
          results.map((r) => r.userId),
          results.map((r) => r.impressions),
          results.map((r) => r.likes),
          results.map((r) => r.expectedLikes),
          results.map((r) => r.score),
          results.map((r) => r.band),
        ],
      );
    }
    return { ran: true, banded: results.filter((r) => r.score !== null).length };
  });
}

/**
 * Extra condition for candidate selection (Discover and the Wheel): people in my band or below,
 * people still in their first two weeks, and a small share of the band just above mine. The share
 * is chosen by a hash of both ids and the date, so it is stable for a day and differs between people.
 * With UNDO+ the range reaches `premiumBandsAbove` bands above mine instead, in full; with UNDUX it
 * covers every band.
 */
export function discoveryRangeSql(tier: PremiumTier | null = null): string {
  if (tier === 'undux') return '';
  const band = (who: string) => `coalesce((select ds.band from discovery_stats ds where ds.user_id = ${who}.id), ${RANGE.middleBand})`;
  if (tier === 'plus') {
    return `
       and (
         ${band('c')} <= ${band('me')} + ${RANGE.premiumBandsAbove}
         or cp.created_at > now() - interval '${RANGE.explorationDays} days'
       )`;
  }
  return `
       and (
         ${band('c')} <= ${band('me')}
         or cp.created_at > now() - interval '${RANGE.explorationDays} days'
         or (
           ${band('c')} = ${band('me')} + 1
           and (hashtext(me.id::text || c.id::text || current_date::text) & 2147483647) % 100 < ${RANGE.abovePercent}
         )
       )`;
}

/** Recalculates bands now and then every 15 minutes, while the range is switched on. */
export function startDiscoveryRangeJob(
  pool: Pool,
  config: Config,
  log: { info: (msg: string) => void; error: (obj: unknown, msg: string) => void },
): () => void {
  if (!config.discoveryRange.enabled) return () => undefined;
  const run = () =>
    recomputeBands(pool, config.discoveryRange.minPopulation)
      .then((r) => {
        if (r.ran) log.info(`Discovery range: ${r.banded} people have a band of their own`);
      })
      .catch((err) => log.error(err, 'Discovery range recalculation failed'));
  const first = setTimeout(run, 5_000);
  const every = setInterval(run, 15 * 60_000);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
