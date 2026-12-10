import { randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  interestCategory,
  interestLabel,
  WheelSpinInput,
  type DiscoveryMode,
  type PremiumTier,
  type WheelAllowanceDto,
  type WheelSegmentDto,
  type WheelSpinDto,
  type WheelSpinResultDto,
  type WheelStateDto,
} from '@undo/shared';
import type { Config } from '../config';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { HttpError } from '../errors';
import { parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { loadPersonCards } from '../people';
import { eligibleCandidatesSql } from '../discovery/eligibility';
import { candidateFilters, loadViewer, pickCandidates, type PickedCandidate } from '../discovery/candidates';
import { RANGE_NOTE } from '../discovery/routes';
import { premiumTier } from '../premium/service';
import { WHEEL_SPINS_PER_HOUR } from './limits';

/** Most people on the wheel at once. Fewer when fewer people fit. */
export const WHEEL_SIZE = 8;

export const WHEEL_EXPLANATIONS: Record<DiscoveryMode, string> = {
  compatibility:
    'For you: the wheel holds up to 8 of the people who fit you best right now, ranked the same way as Discover: shared interests, shared languages, shared intent tags (relationship, casual, friends), distance and recent activity. Where it stops is drawn at random, and better fits are more likely. Looks are never rated, and nobody can pay to be on the wheel.',
  random:
    'Random: the wheel holds up to 8 people picked at random from everyone who matches your filters and whose filters you match. Where it stops is random too, with every slice equally likely. No ranking is used.',
};

export function wheelExplanations(config: Config): Record<DiscoveryMode, string> {
  const note = config.discoveryRange.enabled ? RANGE_NOTE : '';
  return { compatibility: WHEEL_EXPLANATIONS.compatibility + note, random: WHEEL_EXPLANATIONS.random + note };
}

/** Cryptographically random float in [0, 1). */
function uniform(): number {
  return randomInt(0, 2 ** 48 - 1) / 2 ** 48;
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Random mode: every slice equally likely. Compatibility: proportional to the fit score. */
export function chooseIndex(mode: DiscoveryMode, people: Array<Pick<PickedCandidate, 'score'>>, draw = uniform()): number {
  if (mode === 'random') return Math.min(people.length - 1, Math.floor(draw * people.length));
  const weights = people.map((p) => Math.max(p.score, 0.1));
  let target = draw * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) {
    target -= weights[i]!;
    if (target < 0) return i;
  }
  return weights.length - 1;
}

/** One interest per slice, preferring shared ones and avoiding repeats across the wheel. */
export function segmentsFor(people: Array<Pick<PickedCandidate, 'sharedInterests' | 'interests'>>): WheelSegmentDto[] {
  const used = new Set<string>();
  return people.map((p) => {
    const options = [...p.sharedInterests, ...p.interests.filter((i) => !p.sharedInterests.includes(i))];
    const slug = options.find((i) => !used.has(i)) ?? options[0];
    if (!slug) return { label: 'Someone new', category: null };
    used.add(slug);
    return { label: interestLabel(slug), category: interestCategory(slug) };
  });
}

interface SpinRow {
  id: string;
  mode: DiscoveryMode;
  result_user_id: string | null;
  segments: WheelSegmentDto[];
  result_index: number;
  reasons: string[];
  created_at: Date;
}

export function registerWheelRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;
  const { dailyFreeSpins, premiumDailySpins, timeZone } = config.wheel;
  const zoneName = timeZone === 'Europe/London' ? 'UK time' : timeZone;

  /** Every spin today counts; UNDO+ raises the daily number, and UNDUX has no daily limit. */
  async function allowance(db: Queryable, userId: string, tier: PremiumTier | null): Promise<WheelAllowanceDto> {
    const { rows } = await db.query<{ used: number; resets_at: Date }>(
      `select count(s.id)::int as used,
              ((date_trunc('day', now() at time zone $2) + interval '1 day') at time zone $2) as resets_at
         from (select 1) one
         left join wheel_spins s
           on s.user_id = $1
          and s.created_at >= (date_trunc('day', now() at time zone $2) at time zone $2)`,
      [userId, timeZone],
    );
    const used = rows[0]!.used;
    const daily = tier === 'undux' ? null : tier === 'plus' ? premiumDailySpins : dailyFreeSpins;
    return {
      daily,
      used,
      left: daily === null ? null : Math.max(0, daily - used),
      resetsAt: rows[0]!.resets_at.toISOString(),
      timeZone,
      premium: tier !== null,
      tier,
      freeDaily: dailyFreeSpins,
      perHour: WHEEL_SPINS_PER_HOUR,
    };
  }

  async function toDto(db: Queryable, viewerId: string, viewerInterests: string[], row: SpinRow): Promise<WheelSpinDto | null> {
    if (!row.result_user_id) return null;
    const cards = await loadPersonCards(db, config, viewerId, [row.result_user_id]);
    const card = cards.get(row.result_user_id);
    if (!card) return null;
    const mine = new Set(viewerInterests);
    return {
      spinId: row.id,
      mode: row.mode,
      segments: row.segments,
      resultIndex: row.result_index,
      person: { ...card, reasons: row.reasons, sharedInterests: card.interests.filter((i) => mine.has(i)) },
      createdAt: row.created_at.toISOString(),
    };
  }

  app.get('/v1/wheel', { preHandler: guards.onboarded }, async (req): Promise<WheelStateDto> => {
    const auth = authOf(req);
    const current = await allowance(pool, auth.userId, await premiumTier(pool, auth.userId));
    // Today's latest spin, if that person is still someone you could like or pass on.
    const { rows } = await pool.query<SpinRow>(
      `select id, mode, result_user_id, segments, result_index, reasons, created_at
         from wheel_spins
        where user_id = $1 and created_at >= (date_trunc('day', now() at time zone $2) at time zone $2)
        order by created_at desc limit 1`,
      [auth.userId, timeZone],
    );
    let pending: WheelSpinDto | null = null;
    const last = rows[0];
    if (last?.result_user_id) {
      const still = await pool.query(
        `${eligibleCandidatesSql({ excludeMySwipes: true, sensitiveFilters: config.sensitive.enabled, extraWhere: 'and c.id = $2' })}`,
        [auth.userId, last.result_user_id],
      );
      if (still.rowCount) {
        const viewer = await loadViewer(pool, auth.userId);
        pending = await toDto(pool, auth.userId, viewer.interests, last);
      }
    }
    return { allowance: current, explanations: wheelExplanations(config), pending };
  });

  app.post('/v1/wheel/spins', { preHandler: guards.onboarded }, async (req): Promise<WheelSpinResultDto> => {
    const auth = authOf(req);
    await limiter.hit('wheel-spin', auth.userId, WHEEL_SPINS_PER_HOUR, 3600);
    const { mode } = parse(WheelSpinInput, req.body);

    return withTransaction(pool, async (db) => {
      // One spin at a time per member, so two quick taps cannot both use the last spin.
      await db.query(`select pg_advisory_xact_lock(hashtextextended('wheel:' || $1::text, 0))`, [auth.userId]);
      const tier = await premiumTier(db, auth.userId);
      const before = await allowance(db, auth.userId, tier);
      if (before.left !== null && before.left <= 0) {
        throw new HttpError(
          409,
          'no_spins_left',
          `You’ve used today’s ${before.daily} spins. They come back at midnight, ${zoneName}.`,
        );
      }

      const viewer = await loadViewer(db, auth.userId);
      const ranked = await pickCandidates(db, auth.userId, viewer, mode, WHEEL_SIZE, candidateFilters(config, tier));
      if (ranked.length === 0) return { spin: null, allowance: before };
      // Compatibility candidates arrive best-first; shuffle so a slice's position says nothing.
      const people = mode === 'random' ? ranked : shuffle(ranked);
      const index = chooseIndex(mode, people);
      const chosen = people[index]!;
      const segments = segmentsFor(people);

      const { rows } = await db.query<SpinRow>(
        `insert into wheel_spins (user_id, mode, result_user_id, segments, result_index, reasons, allowance_source)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning id, mode, result_user_id, segments, result_index, reasons, created_at`,
        [
          auth.userId,
          mode,
          chosen.id,
          JSON.stringify(segments),
          index,
          JSON.stringify(chosen.reasons),
          // Spins past the free number are the paid extra (UNDO+ or UNDUX).
          before.used >= dailyFreeSpins ? 'premium' : 'daily_free',
        ],
      );
      const spin = await toDto(db, auth.userId, viewer.interests, rows[0]!);
      if (!spin) throw new HttpError(409, 'wheel_retry', 'That person just became unavailable. Spin again: this one was not counted.');
      return { spin, allowance: { ...before, used: before.used + 1, left: before.left === null ? null : before.left - 1 } };
    });
  });
}
