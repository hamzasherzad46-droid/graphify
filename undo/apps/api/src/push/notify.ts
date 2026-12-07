import type { AppDeps } from '../context';
import { encryptPayload, fromB64url, vapidAuthorization } from './webpush';

export type NoticeTopic = 'messages' | 'matches' | 'plans';

export interface Notice {
  /** Which setting turns it off. Plan reminders count as plans. */
  topic: NoticeTopic;
  /** Shown when the person has chosen to see names and message text. */
  detailed: { title: string; body: string };
  /** Shown otherwise: what kind of thing happened, without who or what. */
  discreet: { title: string; body: string };
  /** Where tapping it goes in the app. */
  url: string;
  /** A newer notification with the same tag replaces the older one on the device. */
  tag: string;
  /** Seconds a push service keeps it while the device is offline. */
  ttl?: number;
  urgency?: 'normal' | 'high';
  /** Send even when the app is open on one of their screens (plan reminders). */
  evenIfOnScreen?: boolean;
}

/** What the service worker receives (decrypted on the device). */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

interface SubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

type Deps = Pick<AppDeps, 'pool' | 'config' | 'push'>;

/** A subscription that failed this many times in a row is dropped. */
const MAX_FAILURES = 20;

const clip = (text: string, max = 140) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/**
 * Encrypts and sends one payload to each subscription, and keeps the list tidy: a subscription the
 * push service says is gone (404, 410) or was made for another key (403) is deleted.
 */
export async function deliver(
  deps: Deps,
  subscriptions: SubscriptionRow[],
  payload: PushPayload,
  opts: { ttl?: number; urgency?: 'normal' | 'high' } = {},
): Promise<{ sent: number; failed: number }> {
  const plaintext = Buffer.from(JSON.stringify(payload));
  const results = await Promise.all(
    subscriptions.map(async (sub) => {
      const body = encryptPayload(plaintext, fromB64url(sub.p256dh), fromB64url(sub.auth));
      const status = await deps.push.send({
        endpoint: sub.endpoint,
        headers: {
          authorization: vapidAuthorization(sub.endpoint, deps.config.push.subject, deps.config.push.keys),
          'content-encoding': 'aes128gcm',
          'content-type': 'application/octet-stream',
          ttl: String(Math.max(0, Math.round(opts.ttl ?? 86_400))),
          urgency: opts.urgency ?? 'normal',
        },
        body,
      });
      if (status >= 200 && status < 300) {
        await deps.pool.query(`update push_subscriptions set last_success_at = now(), failures = 0 where id = $1`, [sub.id]);
        return true;
      }
      if (status === 404 || status === 410 || status === 403) {
        await deps.pool.query(`delete from push_subscriptions where id = $1`, [sub.id]);
      } else {
        await deps.pool.query(
          `with f as (update push_subscriptions set failures = failures + 1 where id = $1 returning id, failures)
           delete from push_subscriptions p using f where p.id = f.id and f.failures >= $2`,
          [sub.id, MAX_FAILURES],
        );
      }
      return false;
    }),
  );
  const sent = results.filter(Boolean).length;
  return { sent, failed: results.length - sent };
}

/** Subscriptions of a person's signed-in devices (signing out of a device stops its notifications). */
export async function activeSubscriptions(deps: Deps, userId: string, sessionId?: string): Promise<SubscriptionRow[]> {
  const { rows } = await deps.pool.query<SubscriptionRow>(
    `select ps.id, ps.endpoint, ps.p256dh, ps.auth
       from push_subscriptions ps join sessions s on s.id = ps.session_id
      where ps.user_id = $1 and s.revoked_at is null and s.expires_at > now()
        and ($2::uuid is null or ps.session_id = $2)`,
    [userId, sessionId ?? null],
  );
  return rows;
}

/**
 * Notifies one person on their devices, if they want this kind of notification, their account is
 * active, and (unless `evenIfOnScreen`) the app isn't open on one of their screens.
 */
export async function notify(deps: Deps, userId: string, notice: Notice): Promise<{ sent: number; failed: number }> {
  const { rows } = await deps.pool.query<{
    status: string;
    messages: boolean;
    matches: boolean;
    plans: boolean;
    previews: boolean;
    on_screen: boolean;
  }>(
    `select u.status,
            coalesce(ns.messages, true) as messages, coalesce(ns.matches, true) as matches,
            coalesce(ns.plans, true) as plans, coalesce(ns.previews, false) as previews,
            exists (select 1 from realtime_presence p
                     where p.user_id = u.id and p.visible and p.seen_at > now() - interval '70 seconds') as on_screen
       from users u left join notification_settings ns on ns.user_id = u.id
      where u.id = $1`,
    [userId],
  );
  const who = rows[0];
  if (!who || who.status !== 'active' || !who[notice.topic]) return { sent: 0, failed: 0 };
  if (who.on_screen && !notice.evenIfOnScreen) return { sent: 0, failed: 0 };
  const subscriptions = await activeSubscriptions(deps, userId);
  if (!subscriptions.length) return { sent: 0, failed: 0 };
  const text = who.previews ? notice.detailed : notice.discreet;
  return deliver(deps, subscriptions, { title: clip(text.title, 60), body: clip(text.body), url: notice.url, tag: notice.tag }, notice);
}

const inFlight = new Set<Promise<unknown>>();

/**
 * Runs work in the background without holding up the request; failures are logged, never thrown.
 * The server waits for these before shutting down (see notificationsSettled).
 */
export function inBackground(work: () => Promise<unknown>, log: { error: (obj: unknown, msg: string) => void }, what: string): void {
  const p = work()
    .catch((err) => log.error(err, what))
    .finally(() => inFlight.delete(p));
  inFlight.add(p);
}

/** Resolves once every background notification started so far has finished. */
export async function notificationsSettled(): Promise<void> {
  while (inFlight.size) await Promise.allSettled([...inFlight]);
}

export function notifyLater(
  deps: Deps,
  log: { error: (obj: unknown, msg: string) => void },
  userId: string,
  notice: Notice,
): void {
  inBackground(() => notify(deps, userId, notice), log, 'Notification failed');
}

const DISCREET_TITLE = 'UNDO';

export function messageNotice(conversationId: string, senderName: string | null, kind: 'text' | 'image' | 'voice', body: string): Notice {
  return {
    topic: 'messages',
    detailed: {
      title: senderName ?? 'New message',
      body: kind === 'image' ? 'Sent a photo' : kind === 'voice' ? 'Sent a voice message' : body,
    },
    discreet: { title: DISCREET_TITLE, body: 'You have a new message' },
    url: `/chat/${conversationId}`,
    tag: `chat-${conversationId}`,
  };
}

export function matchNotice(conversationId: string, otherName: string | null): Notice {
  return {
    topic: 'matches',
    detailed: { title: 'It’s a match', body: otherName ? `You and ${otherName} like each other. Say hello.` : 'Say hello.' },
    discreet: { title: DISCREET_TITLE, body: 'You have a new match' },
    url: `/chat/${conversationId}`,
    tag: `match-${conversationId}`,
  };
}

export type PlanChange = 'started' | 'idea' | 'confirmed' | 'reopened' | 'cancelled';

export function planNotice(planId: string, change: PlanChange, actorName: string | null, planTitle: string, ideaTitle?: string): Notice {
  const who = actorName ?? 'Your match';
  const body: Record<PlanChange, string> = {
    started: `${who} started a plan: ${planTitle}`,
    idea: `${who} suggested ${ideaTitle ?? 'an idea'}. Yes or no?`,
    confirmed: `${who} confirmed it: ${ideaTitle ?? planTitle}`,
    reopened: `${who} wants to change plans: ${planTitle}`,
    cancelled: `${who} cancelled the plan: ${planTitle}`,
  };
  return {
    topic: 'plans',
    detailed: { title: change === 'confirmed' ? 'It’s a plan' : 'Plans', body: body[change] },
    discreet: { title: DISCREET_TITLE, body: change === 'confirmed' ? 'A plan was confirmed' : 'There’s an update to a plan' },
    url: `/plan/${planId}`,
    tag: `plan-${planId}`,
  };
}

/** "2 hours", "1 hour 30 minutes", "45 minutes" (rounded to 5 minutes, at least 5). */
export function inAbout(ms: number): string {
  const minutes = Math.max(5, Math.round(ms / 300_000) * 5);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : '';
  const mins = m ? `${m} minutes` : '';
  return [hours, mins].filter(Boolean).join(' ');
}

export function reminderNotice(planId: string, ideaTitle: string, otherName: string | null, startsAt: Date, now = Date.now()): Notice {
  const ms = startsAt.getTime() - now;
  return {
    topic: 'plans',
    detailed: {
      title: otherName ? `${ideaTitle} with ${otherName}` : ideaTitle,
      body: `Starts in ${inAbout(ms)}. Meet somewhere public and tell a friend where you’re going.`,
    },
    discreet: { title: DISCREET_TITLE, body: `You have a plan in ${inAbout(ms)}` },
    url: `/plan/${planId}`,
    tag: `reminder-${planId}`,
    ttl: Math.max(60, Math.floor(ms / 1000)),
    urgency: 'high',
    evenIfOnScreen: true,
  };
}

export async function displayNameOf(deps: Pick<AppDeps, 'pool'>, userId: string): Promise<string | null> {
  const { rows } = await deps.pool.query<{ display_name: string }>(`select display_name from profiles where user_id = $1`, [userId]);
  return rows[0]?.display_name ?? null;
}

/** A new message for `recipientId` (photos only once they're approved). */
export function notifyMessage(
  deps: Deps,
  log: { error: (obj: unknown, msg: string) => void },
  recipientId: string,
  message: { conversation_id: string; sender_id: string | null; kind: 'text' | 'image' | 'voice'; body: string },
): void {
  inBackground(
    async () => {
      const name = message.sender_id ? await displayNameOf(deps, message.sender_id) : null;
      await notify(deps, recipientId, messageNotice(message.conversation_id, name, message.kind, message.body));
    },
    log,
    'Message notification failed',
  );
}
