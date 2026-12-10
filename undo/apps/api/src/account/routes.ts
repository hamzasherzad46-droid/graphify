import type { FastifyInstance } from 'fastify';
import { DeleteAccountInput, type MatchOrigin } from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction } from '../db';
import { HttpError } from '../errors';
import { parse } from '../lib/validate';
import { audit } from '../audit';
import { authOf, type Guards } from '../auth/guards';
import { verifyPassword } from '../auth/passwords';
import { loadMe } from '../profiles/me';
import { publishMatchRemoved, type MatchRecord } from '../matching/routes';
import { RANGE } from '../discovery/range';
import { exportSensitive } from '../sensitive/routes';
import { exportCompanion } from '../companion/routes';
import { exportPremium } from '../premium/routes';
import { exportCoach } from '../coach/routes';
import { exportSpark } from '../spark/routes';
import { exportIntros } from '../matchmaker/routes';
import { exportMeetups } from '../meetups/service';
import { exportRightNow } from '../rightnow/routes';
import { exportSafety } from '../safety/checkins';
import { exportEvents } from '../irl/events-routes';
import { exportGroupPlans } from '../irl/plans-routes';
import { cancelLiveSubscriptions } from '../premium/service';
import { stripeFromConfig } from '../premium/stripe';
import { signMediaUrl } from '../media/signing';

export function registerAccountRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, storage, pubsub, limiter } = deps;

  // UK GDPR Article 15/20: everything we hold about the person, in a portable format.
  app.get('/v1/me/export', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    await limiter.hit('export', auth.userId, 10, 86_400);
    const id = auth.userId;
    const q = async (sql: string) => (await pool.query(sql, [id])).rows;
    const me = await loadMe(pool, config, id);
    const data = {
      exportedAt: new Date().toISOString(),
      account: (
        await q(`select email, date_of_birth, status, suspended_until, email_verified_at, age_verified_at,
                        terms_version, privacy_version, created_at, last_active_at from users where id = $1`)
      )[0],
      profile: me.profile,
      preferences: me.preferences,
      // The private discovery range is never shown as a number in the app, but it is yours to see here.
      discoveryRange: {
        switchedOn: config.discoveryRange.enabled,
        explanation:
          `A band from 1 to 10 (5 is the middle), from how people who saw your profile in the last ${RANGE.windowDays} days chose, ` +
          'weighted by how selective each of them is. It decides which bands you are shown, only while the discovery range is switched on. ' +
          'Photos, appearance, ethnicity, skin tone and messages are never used.',
        held: (
          await q(`select band, impressions, likes, expected_likes, score, updated_at from discovery_stats where user_id = $1`)
        )[0] ?? { band: 5, note: 'No history yet: everyone starts in the middle band.' },
      },
      ethnicityAndSkinTone: await exportSensitive(pool, config, id),
      privacy: me.privacy,
      photos: me.photos,
      ageChecks: await q(`select provider, method, status, created_at, completed_at from age_checks where user_id = $1`),
      sessions: await q(
        `select created_at, last_used_at, expires_at, revoked_at, user_agent from sessions where user_id = $1 order by created_at`,
      ),
      swipes: await q(`select target_id, action, created_at from swipes where actor_id = $1 order by created_at`),
      connectCode: await q(`select code, created_at from connect_codes where user_id = $1`),
      connections: await q(
        `select case when user_low = $1 then user_high else user_low end as other_user_id,
                status, requested_by = $1 as you_asked, created_at, accepted_at
           from connections where $1 in (user_low, user_high) order by created_at`,
      ),
      wheelSpins: await q(
        `select mode, result_user_id, segments, reasons, created_at from wheel_spins where user_id = $1 order by created_at`,
      ),
      matches: await q(
        `select id, case when user_low = $1 then user_high else user_low end as other_user_id, created_at
           from matches where $1 in (user_low, user_high)`,
      ),
      // Photos and voice messages you sent come with a link to download each one (valid for an
      // hour or two).
      messagesSent: (
        await pool.query<{
          conversation_id: string;
          kind: string;
          body: string;
          created_at: Date;
          storage_key: string | null;
          photo_status: string | null;
          voice_key: string | null;
          duration_ms: number | null;
        }>(
          `select m.conversation_id, m.kind, m.body, m.created_at, mi.storage_key, mi.moderation_status as photo_status,
                  mv.storage_key as voice_key, mv.duration_ms
             from messages m
             left join message_images mi on mi.message_id = m.id
             left join message_voice mv on mv.message_id = m.id
            where m.sender_id = $1 order by m.id`,
          [id],
        )
      ).rows.map(({ storage_key, photo_status, voice_key, duration_ms, ...m }) =>
        m.kind === 'image'
          ? { ...m, photo: { status: photo_status, url: storage_key ? signMediaUrl(config.publicApiUrl, config.appSecret, storage_key) : null } }
          : m.kind === 'voice'
            ? { ...m, voice: { durationMs: duration_ms, url: voice_key ? signMediaUrl(config.publicApiUrl, config.appSecret, voice_key) : null } }
            : m,
      ),
      reactions: await q(`select message_id::text, emoji, created_at from message_reactions where user_id = $1`),
      // Notifications: your choices, and which push service each device uses (its address and
      // keys are left out: they only work for sending to that device).
      notificationSettings: (
        await q(`select messages, matches, plans, previews, updated_at from notification_settings where user_id = $1`)
      )[0] ?? { messages: true, matches: true, plans: true, previews: false, note: 'Defaults: never changed.' },
      notificationDevices: await q(
        `select split_part(split_part(endpoint, '://', 2), '/', 1) as push_service, user_agent, created_at, last_success_at
           from push_subscriptions where user_id = $1 order by created_at`,
      ),
      // Planner Lite: plans you started, ideas you suggested and how you voted.
      plansStarted: await q(
        `select o.id, o.match_id, o.title, o.status, o.created_at, o.confirmed_at, o.cancelled_at
           from outings o where o.creator_id = $1 order by o.created_at`,
      ),
      planIdeas: await q(
        `select op.outing_id as plan_id, op.title, op.place, op.starts_at, op.created_at
           from outing_options op where op.proposed_by = $1 order by op.created_at`,
      ),
      planVotes: await q(
        `select op.outing_id as plan_id, op.title as idea, case when v.value = 1 then 'yes' else 'no' end as vote, v.updated_at
           from outing_votes v join outing_options op on op.id = v.option_id where v.user_id = $1 order by v.updated_at`,
      ),
      // Spark: the questions you were asked and your answers. Profile Coach: your latest review.
      sparkAnswers: await exportSpark(pool, id),
      profileCoach: await exportCoach(pool, id),
      intros: await exportIntros(pool, id),
      meetups: await exportMeetups(pool, id),
      rightNow: await exportRightNow(pool, id),
      safety: await exportSafety(pool, id),
      eventsGoing: await exportEvents(pool, id),
      groupPlans: await exportGroupPlans(pool, id),
      aiBestFriend: await exportCompanion(pool, config, id),
      premium: await exportPremium(pool, id),
      blocks: await q(`select blocked_id, created_at from blocks where blocker_id = $1`),
      reportsMade: await q(
        `select id, category, context, details, status, created_at from reports where reporter_id = $1`,
      ),
      moderationActionsAboutYou: await q(
        `select action, reason, expires_at, created_at from moderation_actions where target_user_id = $1`,
      ),
    };
    await audit(pool, { actorKind: 'user', actorId: id, action: 'account.exported' });
    reply.header('content-disposition', 'attachment; filename="undo-data-export.json"');
    return data;
  });

  // UK GDPR Article 17. Deletion is immediate; reports filed about this person keep their copied
  // evidence (needed for safety and legal obligations), linked by nothing but the report itself.
  app.delete('/v1/me', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    await limiter.hit('delete-account', auth.userId, 10, 3600);
    const { password } = parse(DeleteAccountInput, req.body);
    const { rows } = await pool.query<{ password_hash: string }>(`select password_hash from users where id = $1`, [
      auth.userId,
    ]);
    if (!rows[0] || !(await verifyPassword(rows[0].password_hash, password))) {
      throw new HttpError(401, 'invalid_credentials', 'That password is incorrect.');
    }

    // Premium first: nobody should go on paying for an account that no longer exists.
    try {
      const cancelled = await cancelLiveSubscriptions(pool, stripeFromConfig(config), auth.userId);
      if (cancelled) {
        await audit(pool, {
          actorKind: 'user',
          actorId: auth.userId,
          action: 'premium.cancelled_for_deletion',
          targetKind: 'user',
          targetId: auth.userId,
          metadata: { subscriptions: cancelled },
        });
      }
    } catch (err) {
      req.log.error({ err }, 'Premium could not be cancelled before account deletion');
      throw new HttpError(
        503,
        'premium_cancel_failed',
        'Your UNDO+ or UNDUX subscription couldn’t be cancelled just now, so your account hasn’t been deleted (you would have kept being charged). Try again in a few minutes.',
      );
    }

    const { photoKeys, matches } = await withTransaction(pool, async (db) => {
      const photos = await db.query<{ storage_key: string; thumb_key: string }>(
        `select storage_key, thumb_key from photos where user_id = $1`,
        [auth.userId],
      );
      const m = await db.query<{ id: string; created_at: Date; origin: MatchOrigin; conversation_id: string; other: string }>(
        `select mt.id, mt.created_at, mt.origin, c.id as conversation_id,
                case when mt.user_low = $1 then mt.user_high else mt.user_low end as other
           from matches mt join conversations c on c.match_id = mt.id
          where $1 in (mt.user_low, mt.user_high)`,
        [auth.userId],
      );
      await audit(db, { actorKind: 'user', actorId: auth.userId, action: 'account.deleted', targetKind: 'user', targetId: auth.userId });
      await db.query(`delete from users where id = $1`, [auth.userId]);
      return {
        photoKeys: photos.rows.flatMap((p) => [p.storage_key, p.thumb_key]),
        matches: m.rows.map<MatchRecord>((r) => ({
          matchId: r.id,
          conversationId: r.conversation_id,
          matchedAt: r.created_at,
          userA: auth.userId,
          userB: r.other,
          origin: r.origin,
        })),
      };
    });

    for (const key of photoKeys) await storage.delete(key).catch(() => undefined);
    for (const m of matches) await publishMatchRemoved(deps, m);
    await pubsub.publish(auth.userId, { kind: 'revoke', sessionId: null });
    reply.code(204);
  });
}
