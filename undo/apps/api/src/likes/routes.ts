import type { FastifyInstance } from 'fastify';
import type { LikeCardDto, LikesDto, UndoPassResultDto } from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction } from '../db';
import { HttpError, notFound } from '../errors';
import { authOf, type Guards } from '../auth/guards';
import { eligibleCandidatesSql } from '../discovery/eligibility';
import { loadViewer } from '../discovery/candidates';
import { loadPersonCards } from '../people';
import { premiumTier } from '../premium/service';
import { LIKES_SHOWN, UNDO_PASS_HOURS } from './limits';

/** UNDUX extras: see who likes you, and undo a pass. */
export function registerLikesRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;
  const sensitiveFilters = config.sensitive.enabled;

  // Everyone sees how many; only UNDUX members see who. A like is only listed while the two people
  // could still match, with the same checks as Discover: both people's filters, blocks either way,
  // accounts that are banned, suspended, hidden or unverified, and passes either way. People you've
  // already liked or passed on aren't listed: you've decided.
  app.get('/v1/likes', { preHandler: guards.onboarded }, async (req): Promise<LikesDto> => {
    const auth = authOf(req);
    // The app checks again after each like or pass (at most 60 a minute) and when screens open.
    await limiter.hit('likes', auth.userId, 90, 60);
    const unlocked = (await premiumTier(pool, auth.userId)) === 'undux';
    const { rows } = await pool.query<{ id: string; liked_at: Date; total: number }>(
      `select e.id, l.created_at as liked_at, count(*) over ()::int as total
         from (${eligibleCandidatesSql({ excludeMySwipes: true, sensitiveFilters })}) e
         join swipes l on l.actor_id = e.id and l.target_id = $1 and l.action = 'like'
        order by l.created_at desc, e.id
        limit ${LIKES_SHOWN}`,
      [auth.userId],
    );
    const count = rows[0]?.total ?? 0;
    // Without UNDUX, nothing about who they are leaves the server.
    if (!unlocked || !rows.length) return { count, unlocked, people: [] };

    const viewer = await loadViewer(pool, auth.userId);
    const mine = new Set(viewer.interests);
    const cards = await loadPersonCards(pool, config, auth.userId, rows.map((r) => r.id));
    const people: LikeCardDto[] = [];
    for (const r of rows) {
      const card = cards.get(r.id);
      if (!card) continue;
      people.push({
        ...card,
        reasons: ['Liked you'],
        sharedInterests: card.interests.filter((i) => mine.has(i)),
        likedAt: r.liked_at.toISOString(),
      });
    }
    return { count, unlocked, people };
  });

  // UNDUX: take back your newest pass from the last 24 hours, so that person comes back to Discover.
  // Repeating it works back through earlier passes. People who are no longer available (they blocked
  // you, left, were banned, or no longer fit either person's filters) are skipped.
  app.post('/v1/swipes/undo-pass', { preHandler: guards.onboarded }, async (req): Promise<UndoPassResultDto> => {
    const auth = authOf(req);
    await limiter.hit('undo-pass', auth.userId, 60, 3600);
    if ((await premiumTier(pool, auth.userId)) !== 'undux') {
      throw new HttpError(403, 'undux_required', 'Undoing a pass is part of UNDUX.');
    }
    const targetId = await withTransaction(pool, async (db) => {
      // One undo at a time per member, so two quick taps take back two passes, not the same one twice.
      await db.query(`select pg_advisory_xact_lock(hashtextextended('undo-pass:' || $1::text, 0))`, [auth.userId]);
      const { rows } = await db.query<{ target_id: string }>(
        `select s.target_id from swipes s
          where s.actor_id = $1 and s.action = 'pass' and s.created_at > now() - make_interval(hours => $2::int)
            and s.target_id in (select e.id from (${eligibleCandidatesSql({ excludeMySwipes: false, sensitiveFilters })}) e)
          order by s.created_at desc
          limit 1`,
        [auth.userId, UNDO_PASS_HOURS],
      );
      const target = rows[0]?.target_id;
      if (!target) return null;
      // Only a pass is ever removed: if it became a like meanwhile, that stays.
      await db.query(`delete from swipes where actor_id = $1 and target_id = $2 and action = 'pass'`, [auth.userId, target]);
      return target;
    });
    if (!targetId) {
      throw new HttpError(404, 'nothing_to_undo', `There’s no pass from the last ${UNDO_PASS_HOURS} hours to undo.`);
    }
    const viewer = await loadViewer(pool, auth.userId);
    const card = (await loadPersonCards(pool, config, auth.userId, [targetId])).get(targetId);
    if (!card) throw notFound('That person isn’t available any more.');
    const mine = new Set(viewer.interests);
    return {
      person: { ...card, reasons: ['Back after you undid your pass'], sharedInterests: card.interests.filter((i) => mine.has(i)) },
    };
  });
}
