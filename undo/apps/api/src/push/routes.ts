import type { FastifyInstance } from 'fastify';
import {
  NotificationSettingsInput,
  PushSubscriptionInput,
  PushUnsubscribeInput,
  type NotificationSettingsDto,
  type PushTestResultDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { badRequest, conflict } from '../errors';
import { parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { activeSubscriptions, deliver } from './notify';
import { fromB64url, isValidP256PublicKey } from './webpush';

/** The push services of Chrome, Edge, Firefox and Safari. Nothing else is ever sent to. */
const PUSH_HOSTS = new Set(['fcm.googleapis.com', 'android.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com']);
const PUSH_HOST_SUFFIXES = ['.notify.windows.com', '.push.apple.com'];

/** A device keeps at most this many subscriptions per person (older ones are dropped). */
const MAX_SUBSCRIPTIONS = 10;

export function isAllowedEndpoint(raw: string, allowLocal: boolean): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (allowLocal && (url.protocol === 'http:' || url.protocol === 'https:') && (host === 'localhost' || host === '127.0.0.1')) {
    return true;
  }
  if (url.protocol !== 'https:' || url.port !== '') return false;
  return PUSH_HOSTS.has(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
}

async function settingsOf(deps: AppDeps, userId: string): Promise<NotificationSettingsDto> {
  const { rows } = await deps.pool.query<NotificationSettingsDto>(
    `select coalesce(ns.messages, true) as messages, coalesce(ns.matches, true) as matches,
            coalesce(ns.plans, true) as plans, coalesce(ns.previews, false) as previews,
            (select count(*)::int from push_subscriptions ps join sessions s on s.id = ps.session_id
              where ps.user_id = u.id and s.revoked_at is null and s.expires_at > now()) as devices
       from users u left join notification_settings ns on ns.user_id = u.id
      where u.id = $1`,
    [userId],
  );
  return rows[0]!;
}

export function registerPushRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, limiter, config } = deps;

  // Saves this device's subscription (the browser's PushSubscription as JSON) for this session.
  app.post('/v1/push/subscriptions', { preHandler: guards.member }, async (req, reply) => {
    const auth = authOf(req);
    await limiter.hit('push-subscribe', auth.userId, 30, 3600);
    const input = parse(PushSubscriptionInput, req.body);
    if (!isAllowedEndpoint(input.endpoint, config.push.allowLocalEndpoints)) {
      throw badRequest('push_endpoint', 'This browser’s push service isn’t supported.', { endpoint: 'Not a known push service' });
    }
    const p256dh = fromB64url(input.keys.p256dh);
    const secret = fromB64url(input.keys.auth);
    if (!isValidP256PublicKey(p256dh) || secret.length !== 16) {
      throw badRequest('push_keys', 'The browser sent keys that can’t be used.', { keys: 'Invalid keys' });
    }
    const agent = String(req.headers['user-agent'] ?? '').slice(0, 300) || null;
    await pool.query(
      `insert into push_subscriptions (user_id, session_id, endpoint, p256dh, auth, user_agent)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (endpoint) do update
         set user_id = excluded.user_id, session_id = excluded.session_id, p256dh = excluded.p256dh,
             auth = excluded.auth, user_agent = excluded.user_agent, created_at = now(), failures = 0`,
      [auth.userId, auth.sessionId, input.endpoint, p256dh.toString('base64url'), secret.toString('base64url'), agent],
    );
    await pool.query(
      `delete from push_subscriptions where user_id = $1 and id not in
         (select id from push_subscriptions where user_id = $1 order by created_at desc limit $2)`,
      [auth.userId, MAX_SUBSCRIPTIONS],
    );
    reply.code(204);
  });

  app.delete('/v1/push/subscriptions', { preHandler: guards.auth }, async (req, reply) => {
    const auth = authOf(req);
    const { endpoint } = parse(PushUnsubscribeInput, req.body);
    await pool.query(`delete from push_subscriptions where user_id = $1 and endpoint = $2`, [auth.userId, endpoint]);
    reply.code(204);
  });

  // Sends a test notification to this device, and reports what the push service said.
  app.post('/v1/push/test', { preHandler: guards.member }, async (req): Promise<PushTestResultDto> => {
    const auth = authOf(req);
    await limiter.hit('push-test', auth.userId, 10, 3600);
    const subscriptions = await activeSubscriptions(deps, auth.userId, auth.sessionId);
    if (!subscriptions.length) throw conflict('not_subscribed', 'Notifications aren’t on for this device yet.');
    return deliver(
      deps,
      subscriptions,
      { title: 'UNDO', body: 'Notifications are working on this device.', url: '/settings/notifications', tag: 'test' },
      { ttl: 600, urgency: 'high' },
    );
  });

  app.get('/v1/me/notifications', { preHandler: guards.member }, async (req) => settingsOf(deps, authOf(req).userId));

  app.patch('/v1/me/notifications', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    const input = parse(NotificationSettingsInput, req.body);
    await pool.query(
      `insert into notification_settings (user_id, messages, matches, plans, previews)
       values ($1, coalesce($2, true), coalesce($3, true), coalesce($4, true), coalesce($5, false))
       on conflict (user_id) do update set
         messages = coalesce($2, notification_settings.messages),
         matches = coalesce($3, notification_settings.matches),
         plans = coalesce($4, notification_settings.plans),
         previews = coalesce($5, notification_settings.previews),
         updated_at = now()`,
      [auth.userId, input.messages ?? null, input.matches ?? null, input.plans ?? null, input.previews ?? null],
    );
    return settingsOf(deps, auth.userId);
  });
}
