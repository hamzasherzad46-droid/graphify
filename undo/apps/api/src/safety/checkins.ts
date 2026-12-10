import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  CHECK_IN_MAX_HOURS,
  CHECK_IN_MIN_MINUTES,
  ExtendCheckInInput,
  MEET_VIBE_LABELS,
  RIGHT_NOW_INTENT_LABELS,
  ShareMeetupInput,
  TrustedContactInput,
  type CheckInDto,
  type MeetupDto,
  type MeetVibe,
  type RightNowIntent,
  type SafetyDto,
  type TrustedContactDto,
  type VenueDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import type { Queryable } from '../db';
import { badRequest, conflict, notFound } from '../errors';
import { isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { formatUtc } from '../mail';
import { membershipOf } from '../messaging/routes';
import { notify, type Notice } from '../push/notify';
import { emergencyNumberFor, loadMeetupByConversation, meetupDtoFor, toCheckInDto, type CheckInRow } from '../meetups/service';

const SIGN_OFF = '\n\nUNDO — Meet Differently\nYou’re getting this because an UNDO member chose you as their trusted contact.';
/** The safety link keeps working this long after the check-in time. */
const LINK_HOURS_AFTER = 24;

/** What was shared, copied when it was shared. */
export interface SharedDetails {
  kind: 'blind_date' | 'right_now';
  userName: string;
  otherName: string;
  otherAge: number | null;
  startsAt: string;
  what: string;
  area: string;
  venue: Pick<VenueDto, 'name' | 'kind' | 'address' | 'mapUrl'> | null;
  timeZone: string | null;
  emergencyNumber: string | null;
}

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

/**
 * The safety link for a check-in: derived from its id with the server's secret, so later emails can
 * repeat it while only a hash of it is stored (a database copy alone can't be turned into links).
 */
export function safetyLinkFor(config: { publicApiUrl: string; appSecret: string }, checkInId: string): { token: string; url: string } {
  const token = createHmac('sha256', config.appSecret).update(`safety-link:${checkInId}`).digest('base64url');
  return { token, url: `${config.publicApiUrl}/safe/${token}` };
}

function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** "Saturday 12 December at 19:00 (Europe/London)", or UTC when the time zone isn't known. */
export function formatWhen(iso: string | Date, timeZone: string | null): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (!timeZone) return formatUtc(date);
  const day = date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone });
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone });
  return `${day} at ${time} (${timeZone})`;
}

function placeLine(d: SharedDetails): string {
  if (!d.venue) return `${d.area} (a public place they choose there)`;
  return [d.venue.name, d.venue.kind, d.venue.address].filter(Boolean).join(', ') + `\nMap: ${d.venue.mapUrl}`;
}

function helpLine(d: SharedDetails): string {
  return d.emergencyNumber
    ? `If you can’t reach them and you’re worried they’re in danger, call ${d.emergencyNumber}.`
    : 'If you can’t reach them and you’re worried they’re in danger, call your local emergency number.';
}

export const safetyEmails = {
  shared: (d: SharedDetails, contactName: string, link: string, checkInAt: Date) => ({
    subject: `${d.userName} shared their date details with you`,
    text:
      `Hi ${contactName},\n\n${d.userName} is meeting someone from UNDO and asked us to share the details with you, so someone they trust knows where they’ll be.\n\n` +
      `Who: ${d.otherName}${d.otherAge ? `, ${d.otherAge}` : ''}\nWhat: ${d.what}\nWhen: ${formatWhen(d.startsAt, d.timeZone)}\nWhere: ${placeLine(d)}\n\n` +
      `${d.userName} plans to check in by ${formatWhen(checkInAt, d.timeZone)}. If they don’t, we’ll email you.\n\n` +
      `See the latest: ${link}\n\n${helpLine(d)}\n\nIf you don’t know ${d.userName}, you can ignore this email.${SIGN_OFF}`,
  }),
  missed: (d: SharedDetails, contactName: string, link: string, checkInAt: Date) => ({
    subject: `${d.userName} hasn’t checked in`,
    text:
      `Hi ${contactName},\n\n${d.userName} was going to check in by ${formatWhen(checkInAt, d.timeZone)} after meeting ${d.otherName}, and hasn’t yet. ` +
      `It may be nothing (a flat phone, a good time), but please try to reach them.\n\n` +
      `Where: ${placeLine(d)}\nWhen they met: ${formatWhen(d.startsAt, d.timeZone)}\n\nSee the latest: ${link}\n\n${helpLine(d)}${SIGN_OFF}`,
  }),
  checkOnMe: (d: SharedDetails, contactName: string, link: string) => ({
    subject: `${d.userName} asked you to check on them`,
    text:
      `Hi ${contactName},\n\n${d.userName} just tapped “Check on me” while meeting ${d.otherName}. Please call or message them now.\n\n` +
      `Where: ${placeLine(d)}\n\nSee the latest: ${link}\n\n${helpLine(d)}${SIGN_OFF}`,
  }),
  ok: (d: SharedDetails, contactName: string) => ({
    subject: `${d.userName} checked in`,
    text: `Hi ${contactName},\n\n${d.userName} checked in and says they’re OK. You don’t need to do anything.${SIGN_OFF}`,
  }),
  stopped: (d: SharedDetails, contactName: string) => ({
    subject: `${d.userName} stopped sharing their date details`,
    text: `Hi ${contactName},\n\n${d.userName} stopped sharing the details of their meeting with ${d.otherName} (plans can change). You won’t get more emails about it.${SIGN_OFF}`,
  }),
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

interface CheckInFull extends CheckInRow {
  user_id: string;
  meetup_id: string | null;
  contact_email: string;
  details: SharedDetails;
  ok_at: Date | null;
  alert_sent_at: Date | null;
  expires_at: Date;
}

/** The page a trusted contact opens from the email. No sign-in; the link itself is the key. */
export function safetyPage(c: CheckInFull | null): string {
  let body: string;
  if (!c || c.expires_at.getTime() < Date.now()) {
    body = `<h1>Safety link</h1><p>This link has expired or doesn’t exist.</p>`;
  } else if (c.status === 'stopped') {
    // Once sharing stops, who and where are no longer shown.
    const name = escapeHtml(c.details.userName);
    body = `<h1>Safety link</h1>
<p class="status" role="status">${name} stopped sharing these details. If they sent you newer ones, use the link in the latest email.</p>
<p>${escapeHtml(helpLine(c.details))}</p>`;
  } else {
    const d = c.details;
    const name = escapeHtml(d.userName);
    let status: string;
    if (c.check_on_me_at && (!c.ok_at || c.check_on_me_at > c.ok_at)) {
      status = `<strong>${name} asked you to check on them</strong> at ${escapeHtml(formatWhen(c.check_on_me_at, d.timeZone))}. Please call or message them now.`;
    } else if (c.status === 'ok') status = `${name} checked in at ${escapeHtml(formatWhen(c.ok_at!, d.timeZone))} and says they’re OK.`;
    else if (c.status === 'alerted') {
      status = `<strong>${name} hasn’t checked in.</strong> They planned to by ${escapeHtml(formatWhen(c.check_in_at, d.timeZone))}. Please try to reach them.`;
    } else status = `${name} plans to check in by ${escapeHtml(formatWhen(c.check_in_at, d.timeZone))}.`;
    const venue = d.venue
      ? `${escapeHtml(d.venue.name)} (${escapeHtml(d.venue.kind)})${d.venue.address ? `, ${escapeHtml(d.venue.address)}` : ''}<br><a href="${escapeHtml(d.venue.mapUrl)}" rel="noopener noreferrer">Open the map</a>`
      : `${escapeHtml(d.area)}`;
    body = `<h1>${name} is meeting someone from UNDO</h1>
<p class="status" role="status">${status}</p>
<dl>
<dt>Who</dt><dd>${escapeHtml(d.otherName)}${d.otherAge ? `, ${d.otherAge}` : ''}</dd>
<dt>What</dt><dd>${escapeHtml(d.what)}</dd>
<dt>When</dt><dd>${escapeHtml(formatWhen(d.startsAt, d.timeZone))}</dd>
<dt>Where</dt><dd>${venue}</dd>
</dl>
<p>${escapeHtml(helpLine(d))}</p>
<p class="small">Updated when you reload this page. Map data © OpenStreetMap contributors.</p>`;
  }
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>UNDO safety link</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #121216; color: #F6F3EE; }
  main { max-width: 520px; margin: 0 auto; padding: 24px; line-height: 1.5; }
  h1 { font-size: 26px; letter-spacing: -0.02em; }
  .status { padding: 16px; border-radius: 14px; background: #1d1d22; }
  dt { font-weight: 700; margin-top: 12px; }
  dd { margin: 2px 0 0; }
  a { color: #9b9dff; }
  .small { opacity: 0.7; font-size: 14px; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

function missedNotice(): Notice {
  return {
    topic: 'plans',
    detailed: { title: 'You haven’t checked in', body: 'We emailed your trusted contact. Tap “I’m OK” if you are.' },
    discreet: { title: 'UNDO', body: 'Please check in' },
    url: '/settings/safety-contact',
    tag: 'check-in',
    urgency: 'high',
    evenIfOnScreen: true,
  };
}

/**
 * Emails trusted contacts whose person didn't check in on time (each check-in is claimed with an
 * update first, so two servers never send the same alert). Returns how many were sent.
 */
export async function sendMissedCheckIns(deps: Pick<AppDeps, 'pool' | 'config' | 'mailer' | 'push'>, log: { error: (obj: unknown, msg: string) => void }): Promise<number> {
  const { rows } = await deps.pool.query<{ id: string; user_id: string; contact_name: string; contact_email: string; details: SharedDetails; check_in_at: Date }>(
    `update safety_checkins set status = 'alerted', alert_sent_at = now()
      where status = 'active' and check_in_at <= now() and expires_at > now()
      returning id, user_id, contact_name, contact_email, details, check_in_at`,
  );
  for (const r of rows) {
    const mail = safetyEmails.missed(r.details, r.contact_name, safetyLinkFor(deps.config, r.id).url, r.check_in_at);
    await deps.mailer.send({ to: r.contact_email, ...mail }).catch((err) => log.error(err, 'Check-in alert email failed'));
    await notify(deps, r.user_id, missedNotice()).catch((err) => log.error(err, 'Check-in notification failed'));
  }
  return rows.length;
}

export function registerCheckInRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, mailer, pubsub } = deps;

  async function contactOf(db: Queryable, userId: string): Promise<TrustedContactDto | null> {
    const { rows } = await db.query<TrustedContactDto>(`select name, email from trusted_contacts where user_id = $1`, [userId]);
    return rows[0] ?? null;
  }

  async function safetyFor(userId: string): Promise<SafetyDto> {
    const { rows } = await pool.query<CheckInRow & { details: SharedDetails }>(
      `select id, contact_name, check_in_at, status, check_on_me_at, details from safety_checkins
        where user_id = $1 and created_at > now() - interval '2 days' order by created_at desc limit 10`,
      [userId],
    );
    return {
      contact: await contactOf(pool, userId),
      checkIns: rows.map((r) => ({ ...toCheckInDto(r), title: `${r.details.what} with ${r.details.otherName}` })),
    };
  }

  async function ownCheckIn(userId: string, id: string): Promise<CheckInFull> {
    if (!isUuid(id)) throw notFound('Check-in not found.');
    const { rows } = await pool.query<CheckInFull>(`select * from safety_checkins where id = $1 and user_id = $2`, [id, userId]);
    const c = rows[0];
    if (!c || c.expires_at.getTime() < Date.now()) throw notFound('This check-in has ended.');
    return c;
  }

  /** The person's meetup changed (their own view only: the other person never sees safety details). */
  async function refresh(userId: string, meetupId: string | null) {
    if (!meetupId) return;
    const { rows } = await pool.query<{ match_id: string; conversation_id: string }>(
      `select mu.match_id, c.id as conversation_id from meetups mu join conversations c on c.match_id = mu.match_id where mu.id = $1`,
      [meetupId],
    );
    if (rows[0]) {
      await pubsub.publish(userId, { kind: 'event', event: { type: 'meetup.updated', matchId: rows[0].match_id, conversationId: rows[0].conversation_id } });
    }
  }

  app.get('/v1/safety', { preHandler: guards.member }, async (req): Promise<SafetyDto> => safetyFor(authOf(req).userId));

  app.put('/v1/safety/contact', { preHandler: guards.member }, async (req): Promise<SafetyDto> => {
    const auth = authOf(req);
    await limiter.hit('trusted-contact', auth.userId, 10, 86_400);
    const input = parse(TrustedContactInput, req.body);
    await pool.query(
      `insert into trusted_contacts (user_id, name, email) values ($1, $2, $3)
       on conflict (user_id) do update set name = excluded.name, email = excluded.email, updated_at = now()`,
      [auth.userId, input.name, input.email],
    );
    return safetyFor(auth.userId);
  });

  app.delete('/v1/safety/contact', { preHandler: guards.member }, async (req): Promise<SafetyDto> => {
    const auth = authOf(req);
    await pool.query(`delete from trusted_contacts where user_id = $1`, [auth.userId]);
    return safetyFor(auth.userId);
  });

  // Share a blind date or Right Now meet with your trusted contact, with a check-in time.
  app.post<{ Params: { id: string } }>('/v1/conversations/:id/meetup/share', { preHandler: guards.member }, async (req): Promise<MeetupDto> => {
    const auth = authOf(req);
    await limiter.hit('safety-share-day', auth.userId, 6, 86_400);
    const input = parse(ShareMeetupInput, req.body);
    const membership = await membershipOf(pool, auth.userId, req.params.id);
    if (!membership) throw notFound('Conversation not found.');
    const m = await loadMeetupByConversation(pool, req.params.id);
    if (!m) throw notFound('There’s no meetup to share in this conversation.');
    const contact = await contactOf(pool, auth.userId);
    if (!contact) throw conflict('no_trusted_contact', 'Add a trusted contact first.');
    const checkInAt = new Date(input.checkInAt);
    const now = Date.now();
    if (checkInAt.getTime() < now + CHECK_IN_MIN_MINUTES * 60_000 - 60_000 || checkInAt.getTime() > now + CHECK_IN_MAX_HOURS * 3_600_000) {
      throw badRequest('check_in_time', `Choose a check-in time between ${CHECK_IN_MIN_MINUTES} minutes and ${CHECK_IN_MAX_HOURS} hours from now.`, {
        checkInAt: 'Choose another time',
      });
    }
    const people = await pool.query<{ user_id: string; display_name: string; age: number; country_code: string }>(
      `select p.user_id, p.display_name, date_part('year', age(u.date_of_birth))::int as age, p.country_code
         from profiles p join users u on u.id = p.user_id where p.user_id in ($1, $2)`,
      [auth.userId, membership.otherId],
    );
    const me = people.rows.find((p) => p.user_id === auth.userId);
    const other = people.rows.find((p) => p.user_id === membership.otherId);
    const details: SharedDetails = {
      kind: m.kind,
      userName: me?.display_name ?? 'An UNDO member',
      otherName: other?.display_name ?? 'an UNDO member',
      otherAge: other?.age ?? null,
      startsAt: m.starts_at.toISOString(),
      what: m.kind === 'blind_date' ? `A blind date (${MEET_VIBE_LABELS[m.vibe as MeetVibe] ?? m.vibe})` : `Meeting now (${RIGHT_NOW_INTENT_LABELS[m.vibe as RightNowIntent] ?? m.vibe})`,
      area: m.area,
      venue: m.venue_status === 'found' && m.venue ? { name: m.venue.name, kind: m.venue.kind, address: m.venue.address, mapUrl: m.venue.mapUrl } : null,
      timeZone: input.timeZone && isTimeZone(input.timeZone) ? input.timeZone : null,
      emergencyNumber: emergencyNumberFor(me?.country_code),
    };
    const id = randomUUID();
    const { token, url: link } = safetyLinkFor(config, id);
    // A new share for the same meetup replaces the old one.
    await pool.query(
      `update safety_checkins set status = 'stopped' where user_id = $1 and meetup_id = $2 and status in ('active', 'alerted')`,
      [auth.userId, m.id],
    );
    await pool.query(
      `insert into safety_checkins (id, user_id, meetup_id, token_hash, contact_name, contact_email, details, check_in_at, expires_at)
       values ($9, $1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        auth.userId,
        m.id,
        hashToken(token),
        contact.name,
        contact.email,
        JSON.stringify(details),
        checkInAt,
        new Date(checkInAt.getTime() + LINK_HOURS_AFTER * 3_600_000),
        id,
      ],
    );
    await mailer.send({ to: contact.email, ...safetyEmails.shared(details, contact.name, link, checkInAt) });
    return meetupDtoFor(pool, auth.userId, m);
  });

  app.post<{ Params: { id: string } }>('/v1/safety/check-ins/:id/ok', { preHandler: guards.member }, async (req): Promise<CheckInDto> => {
    const auth = authOf(req);
    const c = await ownCheckIn(auth.userId, req.params.id);
    if (c.status === 'stopped') throw conflict('check_in_stopped', 'You stopped sharing this.');
    if (c.status !== 'ok') {
      await pool.query(`update safety_checkins set status = 'ok', ok_at = now() where id = $1`, [c.id]);
      await mailer.send({ to: c.contact_email, ...safetyEmails.ok(c.details, c.contact_name) });
    }
    await refresh(auth.userId, c.meetup_id);
    return toCheckInDto((await ownCheckIn(auth.userId, c.id)));
  });

  app.post<{ Params: { id: string } }>('/v1/safety/check-ins/:id/check-on-me', { preHandler: guards.member }, async (req): Promise<CheckInDto> => {
    const auth = authOf(req);
    await limiter.hit('check-on-me', auth.userId, 5, 3600);
    const c = await ownCheckIn(auth.userId, req.params.id);
    if (c.status === 'stopped') throw conflict('check_in_stopped', 'You stopped sharing this.');
    await pool.query(`update safety_checkins set check_on_me_at = now() where id = $1`, [c.id]);
    await mailer.send({ to: c.contact_email, ...safetyEmails.checkOnMe(c.details, c.contact_name, safetyLinkFor(config, c.id).url) });
    const after = await ownCheckIn(auth.userId, c.id);
    await refresh(auth.userId, c.meetup_id);
    return toCheckInDto(after);
  });

  app.post<{ Params: { id: string } }>('/v1/safety/check-ins/:id/extend', { preHandler: guards.member }, async (req): Promise<CheckInDto> => {
    const auth = authOf(req);
    await limiter.hit('check-in-extend', auth.userId, 20, 3600);
    const { minutes } = parse(ExtendCheckInInput, req.body);
    const c = await ownCheckIn(auth.userId, req.params.id);
    if (c.status !== 'active') throw conflict('check_in_not_running', 'The timer isn’t running.');
    const next = new Date(Math.min(c.check_in_at.getTime() + minutes * 60_000, Date.now() + CHECK_IN_MAX_HOURS * 3_600_000));
    await pool.query(`update safety_checkins set check_in_at = $2, expires_at = greatest(expires_at, $3) where id = $1`, [
      c.id,
      next,
      new Date(next.getTime() + LINK_HOURS_AFTER * 3_600_000),
    ]);
    await refresh(auth.userId, c.meetup_id);
    return toCheckInDto(await ownCheckIn(auth.userId, c.id));
  });

  app.post<{ Params: { id: string } }>('/v1/safety/check-ins/:id/stop', { preHandler: guards.member }, async (req): Promise<CheckInDto> => {
    const auth = authOf(req);
    const c = await ownCheckIn(auth.userId, req.params.id);
    if (c.status !== 'stopped') {
      await pool.query(`update safety_checkins set status = 'stopped' where id = $1`, [c.id]);
      await mailer.send({ to: c.contact_email, ...safetyEmails.stopped(c.details, c.contact_name) });
    }
    await refresh(auth.userId, c.meetup_id);
    return toCheckInDto(await ownCheckIn(auth.userId, c.id));
  });

  // The trusted contact's page (no account needed). Exempt from the test copy's password.
  app.get<{ Params: { token: string } }>('/safe/:token', async (req, reply) => {
    await limiter.hit('safety-page', req.ip, 120, 3600);
    const token = req.params.token;
    let row: CheckInFull | null = null;
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
      const { rows } = await pool.query<CheckInFull>(`select * from safety_checkins where token_hash = $1`, [hashToken(token)]);
      row = rows[0] ?? null;
    }
    return reply
      .code(row ? 200 : 404)
      .type('text/html; charset=utf-8')
      .header('cache-control', 'no-store')
      .header('x-robots-tag', 'noindex, nofollow')
      .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'")
      .send(safetyPage(row));
  });
}

export async function exportSafety(db: Queryable, userId: string): Promise<unknown> {
  const contact = await db.query(`select name, email, created_at, updated_at from trusted_contacts where user_id = $1`, [userId]);
  const checkIns = await db.query(
    `select contact_name, contact_email, details, check_in_at, status, check_on_me_at, alert_sent_at, ok_at, created_at
       from safety_checkins where user_id = $1 order by created_at`,
    [userId],
  );
  return { trustedContact: contact.rows[0] ?? null, checkIns: checkIns.rows };
}
