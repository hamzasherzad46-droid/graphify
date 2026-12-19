/**
 * UniCircle chat server on Cloudflare Workers: accounts, friends, real-time messages and flatmate
 * listings. It speaks the same protocol as ../chat-server (the earlier Node version), so the app
 * works with either.
 *
 * One Durable Object ("Hub") holds every open WebSocket, so a message goes straight from one phone
 * to the other. Everything is stored in the object's own SQLite database. Between messages the
 * object sleeps (WebSocket hibernation), keep-alive pings are answered without waking it, and data
 * is read only when it's needed, which keeps a small app well inside Cloudflare's free plan.
 *
 * HTTP (JSON, `Authorization: Bearer <token>` except register):
 *   POST   /api/register         { name, university, course, year } -> { token, me }
 *   GET    /api/me                -> snapshot
 *   PUT    /api/me                { name?, university?, course?, year? }
 *   DELETE /api/me                deletes the account, its friendships and its messages
 *   GET    /api/people?q=         search, or suggestions when q is empty
 *   POST   /api/friends/:action   { id }   action: request | accept | decline | cancel | remove
 *   PUT    /api/flatmate          { profile }   (null to take your listing down)
 *   POST   /api/verify/start      { email }   emails a 6-digit code to a university address
 *   POST   /api/verify/check      { code }    -> snapshot, now verified. If the email already belongs
 *                                 to another account and this one is new and empty, it signs in to that
 *                                 account instead: the snapshot is that account's, plus signedIn { id, token }
 *                                 for this phone (other phones stay signed in)
 *   GET    /api/me/export         everything the server holds about you, as JSON (UK GDPR access)
 *   POST   /api/client-error      { message, stack, where, platform, version } from the app (no sign-in needed)
 *   GET    /api/admin/errors      the newest app errors (admin only)
 *   GET    /api/plan              your plan (Free or Plus), allowances and this month's AI usage
 *   POST   /api/ai/:task          UniCircle AI, counted against your plan (see hub-ai.js)
 *   POST   /api/ai/transcribe     a lecture recording -> transcript with timestamps (see hub-ai.js)
 *   POST   /api/block             { id, blocked }   block or unblock someone
 *   POST   /api/report            { id, reason, note?, block? }   report someone to the app owner
 *   POST   /api/contact           { message, email? }   a message to the app owner (no account needed)
 *   POST   /api/admin/suspend     { id, suspended }   admin only
 *   GET    /api/admin/reports     admin only: the latest reports
 *   /api/push…                     notifications: settings, devices, reminders, a test (push.js)
 *   POST   /api/calendar/fetch    { url }   fetches a university timetable link for the web app; nothing kept (calendar.js)
 *
 * Safety (what Apple asks of apps where people chat): names, courses and flatmate listings can't
 * contain swearing, sexual words or slurs, and slurs are starred out of messages (moderation.js).
 * Anyone can be blocked, which hides each from the other. Reports are emailed to the app owner; three
 * different people reporting someone within a week suspends them until the owner looks. A suspended
 * account can't be found or message anyone, and its university email can't be used again.
 *
 * App Review: REVIEW_EMAIL and REVIEW_CODE (secrets) let Apple's reviewers in without a university
 * email. That code puts them in a sandbox with two demo students, apart from every real student.
 *
 * Students only ever meet students at their own university. Once email codes are switched on (an
 * email key is set, see sendCode), that means a university proved by a code sent to the student's
 * university email: until then they can't search, add friends, message or see flatmate listings.
 * Before email codes are switched on, students are kept to the university they said they're at.
 *
 * The app owner is the one exception: an account that confirms an email listed in OWNER_EMAILS (by
 * the same 6-digit code) is the admin. The admin can find students at every university, add them
 * and message them under the usual rules, and sees every flatmate listing. Students elsewhere still
 * only find students at their own university, but can answer the admin.
 *
 * WebSocket /ws. Client sends { type: 'auth', token } first, then:
 *   { type: 'send', to, text, clientId }  -> { type: 'ack', clientId, message } (or 'error')
 *   { type: 'read', with }                 marks a conversation read
 *   { type: 'away', away }                 the app went to the background (notifications are sent) or came back
 *   { type: 'ping' }                       -> { type: 'pong' }
 * Server pushes: snapshot, message, social, flatmates, presence.
 */
import { DurableObject } from 'cloudflare:workers';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { CORS, HttpError, clean, hash, newId, now } from './util.js';
import { AI_SCHEMA, aiMethods } from './hub-ai.js';
import { BILLING_SCHEMA, billingMethods } from './billing.js';
import { SYNC_SCHEMA, syncMethods } from './sync.js';
import { GROUPS_SCHEMA, groupMethods } from './groups.js';
import { retentionMethods } from './retention.js';
import { PUSH_SCHEMA, pushMethods } from './push.js';
import { calendarMethods } from './calendar.js';
import { UNI_DOMAINS, universityOfEmail } from './universities.js';
import { CODE_MINUTES, sendCode, sendMail } from './email.js';
import { anyNotAllowed, notAllowed, withoutSlurs } from './moderation.js';

const COLORS = ['#3D5BFF', '#7B6CF6', '#1FA38A', '#E07A5F', '#D4A72C', '#C2569B', '#2B8FD6', '#5E6A8F'];
const KEEP = 1000; // messages kept per conversation
const RECENT = 200; // most recent messages sent per conversation on connect (and kept in memory)
const STALE = 75_000; // a connection silent this long (three missed pings) is treated as gone
const SWEEP_EVERY = 60_000;

const convId = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
/** A university name in one form for comparing: "The University of Law" and "university of law" match. */
const uniKey = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const CODE_TRIES = 5;
const APP_URL = 'https://unicircle-fpnq.onrender.com';
const NOT_ALLOWED = 'That has a word that isn’t allowed on UniCircle. Keep it friendly.';
const REASONS = {
  hate: 'Racism or hate',
  harassment: 'Bullying or harassment',
  sexual: 'Sexual content',
  violence: 'Violence, threats or extremism',
  photo: 'Inappropriate photo',
  fake: 'Fake profile',
  spam: 'Spam or scam',
  other: 'Something else',
};
const AUTO_SUSPEND = 3; // different people reporting someone within a week
/** Not a university name, so no real student can ever share this circle. */
const SANDBOX = '#sandbox';
const DEMO = [
  { key: 'demo_sam', name: 'Sam Taylor (demo)', course: 'BSc Computer Science', year: 'Year 2', asks: true },
  {
    key: 'demo_priya',
    name: 'Priya Shah (demo)',
    course: 'BA English Literature',
    year: 'Year 1',
    flatmate: {
      kind: 'room', budgetMin: 140, budgetMax: 140, billsIncluded: true, rooms: 1, housemates: 3, areas: ['Near campus'], tenancyMonths: 12,
      lifestyle: { sleep: 'Flexible', vibe: 'Balanced', tidiness: 2, guests: 'Sometimes', smoker: false, pets: false },
      tags: ['Cooks a lot'], bio: 'A demo listing for App Review: one room in a friendly 4-person house near campus.', visible: true,
    },
  },
];

const reply = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });

// ---------------------------------------------------------------------------------------------
// Front door: answers health checks and CORS itself, hands everything else to the one Hub.

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (path === '/' || path === '/health') return reply(200, { ok: true });
    if (path !== '/ws' && !path.startsWith('/api/')) return reply(404, { error: 'Not found' });
    return env.HUB.get(env.HUB.idFromName('unicircle')).fetch(request);
  },
};

// ---------------------------------------------------------------------------------------------
// Stored form of a user: sets become arrays.

const SETS = ['friends', 'incoming', 'outgoing', 'convWith', 'heardFrom', 'blocked'];
function toStored(u) {
  const out = { ...u };
  for (const k of SETS) out[k] = [...u[k]];
  return out;
}
function fromStored(u) {
  const out = { ...u, lastRead: u.lastRead || {}, flatmate: u.flatmate || null };
  for (const k of SETS) out[k] = new Set(u[k] || []);
  return out;
}

function me(u, admin = false) {
  return { id: u.id, name: u.name, university: u.university, course: u.course, year: u.year, color: u.color, verified: !!u.verified, admin, suspended: !!u.suspended };
}

function listingOf(u) {
  const f = u.flatmate;
  if (!f || !f.visible) return null;
  return { ...f, id: `fm_${u.id}`, personId: u.id, verified: !!u.verified, postedAt: f.updatedAt || u.createdAt };
}

// ---------------------------------------------------------------------------------------------

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, token TEXT NOT NULL, flatmate INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS users_token ON users (token);
      CREATE INDEX IF NOT EXISTS users_flatmate ON users (flatmate);
      CREATE TABLE IF NOT EXISTS messages (conv TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (conv, n)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, times TEXT NOT NULL, until INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS emails (h TEXT PRIMARY KEY, uid TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS banned (h TEXT PRIMARY KEY, at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, at TEXT NOT NULL, by TEXT NOT NULL, about TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS reports_about ON reports (about);
      CREATE TABLE IF NOT EXISTS devices (h TEXT PRIMARY KEY, uid TEXT NOT NULL, at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS devices_uid ON devices (uid);
      CREATE TABLE IF NOT EXISTS errors (id TEXT PRIMARY KEY, at TEXT NOT NULL, data TEXT NOT NULL);
    `);
    this.sql.exec(AI_SCHEMA);
    this.sql.exec(BILLING_SCHEMA);
    this.sql.exec(SYNC_SCHEMA);
    this.sql.exec(GROUPS_SCHEMA);
    this.sql.exec(PUSH_SCHEMA);
    // A secret of this server's own, so stored email fingerprints and codes can't be reversed.
    let pepper = this.sql.exec("SELECT value FROM meta WHERE key = 'pepper'").toArray()[0]?.value;
    if (!pepper) {
      pepper = randomBytes(32).toString('base64url');
      this.sql.exec("INSERT INTO meta (key, value) VALUES ('pepper', ?)", pepper);
    }
    this.pepper = pepper;
    /** Users read so far while awake. Every change is written through to SQLite at once. */
    this.users = new Map();
    this.byToken = new Map();
    this.allLoaded = false;
    /** conversation id -> { n: last message number, msgs: the most recent messages } */
    this.convs = new Map();
    /** user id -> open sockets (rebuilt from the sockets themselves after a sleep) */
    this.sockets = new Map();
    /** socket -> last time it sent us something */
    this.seen = new Map();
    this.buckets = new Map();
    this.lastSweep = 0;
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.uid) this.addSocket(a.uid, ws);
    }
    // Keep-alive pings are answered by Cloudflare without waking this object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
    ctx.blockConcurrencyWhile(async () => this.removeTestAccounts());
  }

  /**
   * One-off: remove the two accounts left behind by automated tests. An account is removed only if
   * its name, university and course match exactly and it has no friends and no chats. Runs once.
   */
  removeTestAccounts() {
    const KEY = 'cleanup_test_accounts_1';
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    if (this.sql.exec('SELECT 1 FROM meta WHERE key = ?', KEY).toArray().length) return;
    const TEST = [
      { name: 'Amira Khan', university: 'University of Leeds', course: 'BSc Psychology' },
      { name: 'Old Phone Test', university: 'University of Leeds', course: 'BSc Psychology' },
    ];
    for (const u of this.allUsers()) {
      const match = TEST.some((t) => u.name === t.name && u.university === t.university && u.course === t.course);
      if (match && !u.friends.size && !u.convWith.size) this.deleteMe(u);
    }
    this.sql.exec('INSERT INTO meta (key, value) VALUES (?, ?)', KEY, new Date().toISOString());
  }

  // -------------------------------------------------------------------------------------------
  // Storage

  remember(u) {
    this.users.set(u.id, u);
    this.byToken.set(u.tokenHash, u.id);
    return u;
  }

  user(id) {
    if (typeof id !== 'string' || !id) return null;
    const hit = this.users.get(id);
    if (hit) return hit;
    const row = this.sql.exec('SELECT data FROM users WHERE id = ?', id).toArray()[0];
    return row ? this.remember(fromStored(JSON.parse(row.data))) : null;
  }

  userByToken(token) {
    if (typeof token !== 'string' || !token) return null;
    const h = hash(token);
    const id = this.byToken.get(h);
    if (id) return this.user(id);
    const row = this.sql.exec('SELECT data FROM users WHERE token = ?', h).toArray()[0];
    if (row) return this.remember(fromStored(JSON.parse(row.data)));
    // A phone that signed in to an existing account has a token of its own.
    const dev = this.sql.exec('SELECT uid FROM devices WHERE h = ?', h).toArray()[0];
    const u = dev && this.user(dev.uid);
    if (u) this.byToken.set(h, u.id);
    return u || null;
  }

  allUsers() {
    if (!this.allLoaded) {
      for (const row of this.sql.exec('SELECT id, data FROM users')) if (!this.users.has(row.id)) this.remember(fromStored(JSON.parse(row.data)));
      this.allLoaded = true;
    }
    return [...this.users.values()];
  }

  /** Students with a flatmate listing up. */
  listers() {
    if (this.allLoaded) return [...this.users.values()].filter((u) => u.flatmate?.visible);
    const out = [];
    for (const row of this.sql.exec('SELECT id, data FROM users WHERE flatmate = 1')) out.push(this.users.get(row.id) || this.remember(fromStored(JSON.parse(row.data))));
    return out;
  }

  saveUser(u) {
    this.sql.exec(
      'INSERT INTO users (id, token, flatmate, data) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET flatmate = excluded.flatmate, data = excluded.data',
      u.id,
      u.tokenHash,
      u.flatmate?.visible ? 1 : 0,
      JSON.stringify(toStored(u)),
    );
  }

  conv(cid) {
    let c = this.convs.get(cid);
    if (!c) {
      const rows = this.sql.exec('SELECT n, data FROM messages WHERE conv = ? ORDER BY n DESC LIMIT ?', cid, RECENT).toArray();
      c = { n: rows[0]?.n ?? 0, msgs: rows.reverse().map((r) => JSON.parse(r.data)) };
      this.convs.set(cid, c);
    }
    return c;
  }

  saveMessage(cid, c, m) {
    c.n += 1;
    c.msgs.push(m);
    if (c.msgs.length > RECENT) c.msgs.splice(0, c.msgs.length - RECENT);
    this.sql.exec('INSERT INTO messages (conv, n, data) VALUES (?, ?, ?)', cid, c.n, JSON.stringify(m));
    if (c.n > KEEP && c.n % 100 === 0) this.sql.exec('DELETE FROM messages WHERE conv = ? AND n <= ?', cid, c.n - KEEP);
  }

  // -------------------------------------------------------------------------------------------
  // Connections and presence

  addSocket(uid, ws) {
    const set = this.sockets.get(uid) || new Set();
    set.add(ws);
    this.sockets.set(uid, set);
  }

  alive(ws) {
    if (ws.readyState !== WebSocket.OPEN) return false;
    const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0;
    const last = Math.max(this.seen.get(ws) || 0, pinged, ws.deserializeAttachment()?.at || 0);
    return Date.now() - last < STALE;
  }

  online(uid) {
    for (const ws of this.sockets.get(uid) || []) if (this.alive(ws)) return true;
    return false;
  }

  /** Forget a closed connection; tell friends if that was the last one. */
  drop(ws) {
    this.seen.delete(ws);
    const uid = ws.deserializeAttachment()?.uid;
    const set = uid && this.sockets.get(uid);
    if (!set || !set.delete(ws)) return;
    if (!set.size) this.sockets.delete(uid);
    const u = this.user(uid);
    if (u && !this.online(uid)) this.pushPresence(u, false);
  }

  /** Close connections that stopped answering (phone locked, network gone) and ones that never signed in. */
  sweep(force = false) {
    const t = Date.now();
    if (!force && t - this.lastSweep < SWEEP_EVERY / 2) return;
    this.lastSweep = t;
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      const gone = a?.uid ? !this.alive(ws) : t - (a?.at || 0) > 10_000;
      if (!gone) continue;
      try {
        ws.close(a?.uid ? 4002 : 4000, a?.uid ? 'stale' : 'auth');
      } catch {}
      this.drop(ws);
    }
  }

  async alarm() {
    this.sweep(true);
    const t = Date.now();
    this.sql.exec('DELETE FROM limits WHERE until < ?', t);
    this.purgeOld();
    for (const [k, v] of this.buckets) if (!v.some((x) => t - x < 3_600_000)) this.buckets.delete(k);
    const more = await this.drainPush();
    // Next: in a second if notifications are still waiting, at the next deadline reminder, and
    // every minute while anyone is connected (to close dead connections).
    const at = Date.now();
    let next = this.ctx.getWebSockets().length ? at + SWEEP_EVERY : Infinity;
    if (more) next = Math.min(next, at + 1000);
    const due = this.nextReminder();
    if (due != null) next = Math.min(next, Math.max(due, at + 500));
    if (next < Infinity) await this.ctx.storage.setAlarm(next);
  }

  // -------------------------------------------------------------------------------------------
  // Views

  /** What someone else sees about a user. Friend lists are never exposed, only friends you share. */
  pub(u, viewer) {
    return {
      id: u.id,
      name: u.name,
      university: u.university,
      course: u.course,
      year: u.year,
      color: u.color,
      verified: !!u.verified,
      friendIds: viewer ? [...u.friends].filter((f) => viewer.friends.has(f)) : [],
      // Only friends see when someone is online.
      online: !!viewer && viewer.friends.has(u.id) && this.online(u.id),
      ...(viewer && this.isAdmin(viewer) ? { suspended: !!u.suspended } : {}),
    };
  }

  // -------------------------------------------------------------------------------------------
  // Who can meet whom

  /** Email codes are switched on: an email key is set (or test codes, on a computer). */
  get codesOn() {
    return !!(this.env.RESEND_KEY || this.env.BREVO_KEY || this.env.DEV_CODES === '1');
  }

  /**
   * The university someone counts as part of, or '' if they can't meet anyone yet. Proved by a
   * university email once codes are on; before that, the one they said they're at.
   */
  circleOf(u) {
    if (u.suspended) return '';
    if (u.verified?.sandbox) return SANDBOX;
    if (u.verified) return uniKey(u.verified.university);
    return this.codesOn ? '' : uniKey(u.university);
  }

  /** Either has blocked the other. */
  blocks(a, b) {
    return a.blocked.has(b.id) || b.blocked.has(a.id);
  }

  sameCircle(a, b) {
    const k = this.circleOf(a);
    return !!k && k === this.circleOf(b);
  }

  /** Why two students can't connect, in words for the app. */
  notSameCircle(u, o) {
    if (u.suspended) return 'Your account is suspended.';
    if (o && this.blocks(u, o)) return 'You can’t connect with this person.';
    return this.circleOf(u) ? 'You can only connect with students at your university.' : 'Confirm your university email first.';
  }

  /**
   * Accounts that proved an email in OWNER_EMAILS with a code. Worked out from the emails table, so
   * it follows the email: another account confirming it takes admin over, and taking the email out
   * of OWNER_EMAILS ends it. Cleared whenever the emails table changes.
   */
  get admins() {
    if (!this.adminIds) {
      this.adminIds = new Set();
      for (const email of this.ownerEmails) {
        const h = this.emailOwner(email);
        const uid = h && this.sql.exec('SELECT uid FROM emails WHERE h = ?', h).toArray()[0]?.uid;
        if (uid) this.adminIds.add(uid);
      }
    }
    return this.adminIds;
  }

  isAdmin(u) {
    return !!u?.verified && this.admins.has(u.id);
  }

  /** Who shows up for the viewer in search and flatmates: their own university, or everyone for the admin. */
  canSee(viewer, o) {
    if (this.blocks(viewer, o)) return false;
    if (this.isAdmin(viewer)) return true;
    return !o.suspended && this.sameCircle(viewer, o);
  }

  /** Whether two people may add or message each other: same university, or one of them is the admin. */
  canMeet(a, b) {
    if (a.suspended || b.suspended || this.blocks(a, b)) return false;
    return this.isAdmin(a) || this.isAdmin(b) || this.sameCircle(a, b);
  }

  flatmatesFor(viewer, owners = this.listers()) {
    const list = [];
    const people = [];
    for (const u of owners) {
      if (u.id === viewer.id || !this.canSee(viewer, u)) continue;
      const l = listingOf(u);
      if (l) {
        list.push(l);
        people.push(this.pub(u, viewer));
      }
    }
    list.sort((a, b) => b.postedAt.localeCompare(a.postedAt));
    return { listings: list, people };
  }

  /** Everyone the user has a connection with, for the people cache on their phone. */
  socialFor(u) {
    const ids = new Set([...u.friends, ...u.incoming, ...u.outgoing, ...u.convWith, ...u.blocked]);
    return {
      people: [...ids].map((id) => this.user(id)).filter(Boolean).map((x) => this.pub(x, u)),
      friends: [...u.friends],
      incoming: [...u.incoming],
      outgoing: [...u.outgoing],
      blocked: [...u.blocked],
    };
  }

  threadsFor(u) {
    const out = [];
    for (const other of u.convWith) {
      if (!this.user(other)) continue;
      const cid = convId(u.id, other);
      const { msgs } = this.conv(cid);
      if (!msgs.length) continue;
      const read = u.lastRead[cid] || '';
      out.push({ with: other, messages: msgs.slice(-RECENT), unread: msgs.filter((m) => m.from === other && m.at > read).length });
    }
    return out;
  }

  snapshot(u) {
    return { type: 'snapshot', me: me(u, this.isAdmin(u)), codesOn: this.codesOn, ...this.socialFor(u), threads: this.threadsFor(u), groups: this.groupsFor(u), flatmates: this.flatmatesFor(u), plan: this.planInfo(u), notify: this.pushPrefs(u) };
  }

  // -------------------------------------------------------------------------------------------
  // Push

  push(uid, event) {
    const set = this.sockets.get(uid);
    if (!set) return;
    const data = JSON.stringify(event);
    for (const ws of set) {
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(data);
      } catch {}
    }
  }

  pushSocial(...ids) {
    for (const id of new Set(ids)) {
      const u = this.sockets.has(id) && this.user(id);
      if (u) this.push(id, { type: 'social', ...this.socialFor(u) });
    }
  }

  pushFlatmates() {
    const owners = this.listers();
    for (const id of this.sockets.keys()) {
      const u = this.user(id);
      if (u) this.push(id, { type: 'flatmates', ...this.flatmatesFor(u, owners) });
    }
  }

  /** Tell someone's friends when they come online or go offline. */
  pushPresence(u, online) {
    for (const f of u.friends) this.push(f, { type: 'presence', id: u.id, online });
  }

  // -------------------------------------------------------------------------------------------
  // Limits

  /** Allow `n` actions per `ms` for this key. `keep` stores the count so it survives a sleep. */
  allow(key, n, ms, keep = false) {
    const t = Date.now();
    let list = this.buckets.get(key);
    if (!list && keep) {
      const row = this.sql.exec('SELECT times FROM limits WHERE key = ?', key).toArray()[0];
      list = row ? JSON.parse(row.times) : [];
    }
    list = (list || []).filter((x) => t - x < ms);
    if (list.length >= n) {
      this.buckets.set(key, list);
      return false;
    }
    list.push(t);
    this.buckets.set(key, list);
    if (keep) this.sql.exec('INSERT OR REPLACE INTO limits (key, times, until) VALUES (?, ?, ?)', key, JSON.stringify(list), t + ms);
    return true;
  }

  // -------------------------------------------------------------------------------------------
  // Actions

  register(body) {
    const name = clean(body.name, 60);
    if (!name) throw new HttpError(400, 'Name is required');
    if (notAllowed(name) || notAllowed(clean(body.course, 100))) throw new HttpError(400, NOT_ALLOWED);
    const token = randomBytes(32).toString('base64url');
    const u = this.remember({
      id: newId('u'),
      name,
      university: clean(body.university, 100),
      course: clean(body.course, 100),
      year: clean(body.year, 40),
      color: COLORS[randomBytes(1)[0] % COLORS.length],
      tokenHash: hash(token),
      createdAt: now(),
      friends: new Set(),
      incoming: new Set(),
      outgoing: new Set(),
      convWith: new Set(),
      heardFrom: new Set(),
      blocked: new Set(),
      lastRead: {},
      flatmate: null,
    });
    this.saveUser(u);
    return { token, me: me(u) };
  }

  updateMe(u, body) {
    if (notAllowed(clean(body.name, 60)) || notAllowed(clean(body.course, 100))) throw new HttpError(400, NOT_ALLOWED);
    for (const [k, max] of [['name', 60], ['university', 100], ['course', 100], ['year', 40]]) {
      if (typeof body[k] === 'string') {
        const v = clean(body[k], max);
        if (k !== 'name' || v) u[k] = v;
      }
    }
    // Moving to another university needs a code from that university's email.
    // The admin can be at any university without a new code.
    let moved = false;
    if (u.verified && uniKey(u.university) !== uniKey(u.verified.university)) {
      if (this.isAdmin(u) || u.verified.sandbox) u.verified = { ...u.verified, university: u.university };
      else {
        this.sql.exec('DELETE FROM emails WHERE uid = ?', u.id);
        this.adminIds = null;
        u.verified = null;
      }
      moved = true;
    }
    this.saveUser(u);
    if (moved) this.push(u.id, this.snapshot(u));
    this.pushSocial(...u.friends, ...u.incoming, ...u.outgoing, ...u.convWith);
    if (u.flatmate?.visible || moved) this.pushFlatmates();
    // A new course or year means a different course group.
    if (!moved) this.pushGroups(u.id);
    return { me: me(u, this.isAdmin(u)) };
  }

  /** `code` is what this account's open connections are closed with (4002: they signed in to another account). */
  deleteMe(u, code = 4001) {
    const touched = new Set([...u.friends, ...u.incoming, ...u.outgoing]);
    for (const id of touched) {
      const o = this.user(id);
      if (!o) continue;
      o.friends.delete(u.id);
      o.incoming.delete(u.id);
      o.outgoing.delete(u.id);
      this.saveUser(o);
    }
    for (const other of u.convWith) {
      const cid = convId(u.id, other);
      this.sql.exec('DELETE FROM messages WHERE conv = ?', cid);
      this.convs.delete(cid);
      const o = this.user(other);
      if (o) {
        o.convWith.delete(u.id);
        o.heardFrom.delete(u.id);
        delete o.lastRead[cid];
        this.saveUser(o);
      }
      touched.add(other);
    }
    this.sql.exec('DELETE FROM users WHERE id = ?', u.id);
    this.sql.exec('DELETE FROM emails WHERE uid = ?', u.id);
    for (const d of this.sql.exec('SELECT h FROM devices WHERE uid = ?', u.id).toArray()) this.byToken.delete(d.h);
    this.sql.exec('DELETE FROM devices WHERE uid = ?', u.id);
    this.sql.exec('DELETE FROM reports WHERE by = ? OR about = ?', u.id, u.id);
    this.sql.exec("DELETE FROM errors WHERE json_extract(data, '$.account') = ?", u.id);
    this.sql.exec('DELETE FROM usage WHERE uid = ?', u.id);
    this.sql.exec('DELETE FROM billing WHERE uid = ?', u.id);
    this.syncDelete(u.id);
    this.groupsDelete(u);
    this.pushDelete(u.id);
    this.adminIds = null;
    this.users.delete(u.id);
    this.byToken.delete(u.tokenHash);
    for (const ws of this.sockets.get(u.id) || []) {
      this.seen.delete(ws);
      try {
        ws.close(code, code === 4001 ? 'deleted' : 'signed-in');
      } catch {}
    }
    this.sockets.delete(u.id);
    this.pushSocial(...touched);
    if (u.flatmate?.visible) this.pushFlatmates();
    return { ok: true };
  }

  friends(u, action, id) {
    const o = this.user(id);
    if (!o || o.id === u.id) throw new HttpError(404, 'No such student');
    if (!this.allow(`fr:${u.id}`, 60, 3_600_000, true)) throw new HttpError(429, 'Too many requests. Try again later.');
    if ((action === 'request' || action === 'accept') && !this.canMeet(u, o)) throw new HttpError(403, this.notSameCircle(u, o));
    if (action === 'request') {
      if (u.friends.has(id)) return { ok: true };
      if (u.incoming.has(id)) return this.friends(u, 'accept', id); // they already asked you
      if (o.demo) return this.friends(o, 'request', u.id) && this.friends(u, 'accept', id); // demo students say yes at once
      u.outgoing.add(id);
      o.incoming.add(u.id);
    } else if (action === 'accept') {
      if (!u.incoming.has(id)) throw new HttpError(409, 'No request to accept');
      u.incoming.delete(id);
      o.outgoing.delete(u.id);
      u.friends.add(id);
      o.friends.add(u.id);
    } else if (action === 'decline') {
      u.incoming.delete(id);
      o.outgoing.delete(u.id);
    } else if (action === 'cancel') {
      u.outgoing.delete(id);
      o.incoming.delete(u.id);
    } else if (action === 'remove') {
      u.friends.delete(id);
      o.friends.delete(u.id);
    } else throw new HttpError(404, 'Unknown action');
    this.saveUser(u);
    this.saveUser(o);
    this.pushSocial(u.id, o.id);
    if (action === 'request' || action === 'accept') this.notifyFriend(u, o, action === 'accept');
    return { ok: true };
  }

  /** Students at your own university only. The admin finds everyone, by university too. */
  people(u, q) {
    const admin = this.isAdmin(u);
    if (!admin && !this.circleOf(u)) return { people: [], locked: true };
    const query = clean(q || '', 60).toLowerCase();
    const course = (u.course || '').toLowerCase();
    const mutual = (o) => [...o.friends].filter((f) => u.friends.has(f)).length;
    const list = this.allUsers()
      .filter((o) => o.id !== u.id && this.canSee(u, o))
      .filter((o) => !query || `${o.name} ${o.course}${admin ? ` ${o.university}` : ''}`.toLowerCase().includes(query))
      .map((o) => ({ o, score: mutual(o) * 4 + (course && o.course.toLowerCase() === course ? 1 : 0) }))
      .sort((a, b) => b.score - a.score || b.o.createdAt.localeCompare(a.o.createdAt))
      .slice(0, 40);
    return { people: list.map(({ o }) => this.pub(o, u)) };
  }

  setFlatmate(u, body) {
    const p = body.profile;
    if (p !== null && (typeof p !== 'object' || Array.isArray(p) || JSON.stringify(p).length > 8000)) throw new HttpError(400, 'Invalid profile');
    if (p && anyNotAllowed(p)) throw new HttpError(400, NOT_ALLOWED);
    u.flatmate = p ? { ...p, bio: clean(p.bio, 1200), updatedAt: now() } : null;
    this.saveUser(u);
    this.pushFlatmates();
    return { ok: true };
  }

  /**
   * Friends can always message each other. So can anyone and a student with a flatmate listing up
   * (they asked to be contacted), and you can always reply to someone who messaged you first.
   */
  canMessage(u, to) {
    return u.friends.has(to.id) || !!to.flatmate?.visible || u.heardFrom.has(to.id);
  }

  // -------------------------------------------------------------------------------------------
  // Safety: blocking, reports, suspension, contact

  /** Blocking hides two people from each other: no search, no listings, no requests, no messages. */
  setBlocked(u, o, on) {
    if (on) {
      u.blocked.add(o.id);
      for (const [a, b] of [[u, o], [o, u]]) {
        a.friends.delete(b.id);
        a.incoming.delete(b.id);
        a.outgoing.delete(b.id);
      }
    } else u.blocked.delete(o.id);
    this.saveUser(u);
    this.saveUser(o);
    this.pushSocial(u.id, o.id);
    // Group messages between them are hidden (or shown again) too.
    this.pushGroups(u.id, o.id);
    if (u.flatmate?.visible || o.flatmate?.visible) this.pushFlatmates();
  }

  block(u, body) {
    const o = this.user(String(body.id || ''));
    if (!o || o.id === u.id) throw new HttpError(404, 'No such student');
    if (!this.allow(`bl:${u.id}`, 60, 3_600_000, true)) throw new HttpError(429, 'Too many requests. Try again later.');
    this.setBlocked(u, o, body.blocked !== false);
    return { ok: true };
  }

  /** Reports are kept and emailed to the app owner. Enough different reporters suspends at once. */
  /** `extra` comes from a group report: what they wrote there, and which group. */
  async report(u, body, extra = null) {
    const o = this.user(String(body.id || ''));
    if (!o || o.id === u.id) throw new HttpError(404, 'No such student');
    if (u.suspended) throw new HttpError(403, 'Your account is suspended.');
    // Only someone who could meet them, or has dealt with them, can report them, so accounts made
    // up just to report someone get nowhere.
    const knows = !!extra?.inGroup || this.sameCircle(u, o) || u.convWith.has(o.id) || u.friends.has(o.id) || u.incoming.has(o.id) || u.outgoing.has(o.id) || this.isAdmin(u);
    if (!knows) throw new HttpError(404, 'No such student');
    if (!this.allow(`rp:${u.id}`, 20, 86_400_000, true)) throw new HttpError(429, 'You’ve sent a lot of reports today. Try again tomorrow.');
    const reason = REASONS[body.reason] ? body.reason : 'other';
    const note = clean(body.note, 1000);
    // What they sent you lately, so the report can be checked.
    const said = extra
      ? extra.said
      : u.convWith.has(o.id)
      ? this.conv(convId(u.id, o.id))
          .msgs.filter((m) => m.from === o.id)
          .slice(-10)
          .map((m) => ({ at: m.at, text: m.text }))
      : [];
    const listing = o.flatmate?.visible ? o.flatmate.bio || '' : '';
    this.sql.exec('INSERT INTO reports (id, at, by, about, data) VALUES (?, ?, ?, ?, ?)', newId('r'), now(), u.id, o.id, JSON.stringify({ reason, note, said, listing, ...(extra ? { context: extra.context } : {}) }));
    if (body.block) this.setBlocked(u, o, true);
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    // With email codes on, reporters count once per university email, so one person with several
    // accounts counts once (and App Review's sandbox accounts, which have no email, don't count).
    const reporters = this.codesOn
      ? this.sql.exec('SELECT COUNT(DISTINCT e.h) AS n FROM reports r JOIN emails e ON e.uid = r.by WHERE r.about = ? AND r.at > ?', o.id, weekAgo).toArray()[0]?.n || 0
      : this.sql.exec('SELECT COUNT(DISTINCT by) AS n FROM reports WHERE about = ? AND at > ?', o.id, weekAgo).toArray()[0]?.n || 0;
    const auto = reporters >= AUTO_SUSPEND && !o.suspended && !o.demo && !this.isAdmin(o);
    if (auto) this.suspend(o, 'reports');
    const text = [
      `${o.name} was reported: ${REASONS[reason]}.`,
      '',
      `Reported: ${o.name} · ${o.course || 'no course'} · ${o.university || 'no university'}${o.verified ? ' (verified)' : ''}`,
      `By: ${u.name} · ${u.university || 'no university'}`,
      note ? `Their note: ${note}` : '',
      extra ? `\n${extra.context}` : '',
      said.length ? `\nWhat ${o.name} ${extra ? 'wrote there' : 'sent them'} lately:\n${said.map((m) => `  ${m.at.slice(0, 16).replace('T', ' ')}  ${m.text}`).join('\n')}` : '',
      listing ? `\nTheir flatmate listing: ${listing}` : '',
      '',
      auto
        ? `${reporters} different people have reported them this week, so they’re suspended until you look.`
        : `Different people reporting them this week: ${reporters}. At ${AUTO_SUSPEND} they’re suspended automatically.`,
      '',
      `To act: open UniCircle, go to Circle, search “${o.name}”, open their profile and tap Suspend.`,
      `Account ids: reported ${o.id}, reporter ${u.id}.`,
    ]
      .filter((l, i, a) => l || a[i - 1])
      .join('\n');
    await sendMail(this.env, [...this.ownerEmails], `UniCircle report: ${o.name} (${REASONS[reason]})`, text);
    return { ok: true };
  }

  /** A suspended account can't be found or contact anyone, and its university email can't come back. */
  suspend(o, by) {
    o.suspended = { at: now(), by };
    const h = this.sql.exec('SELECT h FROM emails WHERE uid = ?', o.id).toArray()[0]?.h;
    if (h) this.sql.exec('INSERT OR REPLACE INTO banned (h, at) VALUES (?, ?)', h, now());
    this.saveUser(o);
    this.push(o.id, this.snapshot(o));
    this.pushSocial(...o.friends, ...o.incoming, ...o.outgoing, ...o.convWith);
    this.pushFlatmates();
  }

  unsuspend(o) {
    o.suspended = null;
    const h = this.sql.exec('SELECT h FROM emails WHERE uid = ?', o.id).toArray()[0]?.h;
    if (h) this.sql.exec('DELETE FROM banned WHERE h = ?', h);
    this.saveUser(o);
    this.push(o.id, this.snapshot(o));
    this.pushSocial(...o.friends, ...o.incoming, ...o.outgoing, ...o.convWith);
    this.pushFlatmates();
  }

  adminSuspend(u, body) {
    if (!this.isAdmin(u)) throw new HttpError(403, 'Only the admin can do that.');
    const o = this.user(String(body.id || ''));
    if (!o || o.id === u.id) throw new HttpError(404, 'No such student');
    if (this.isAdmin(o)) throw new HttpError(400, 'The admin can’t be suspended.');
    if (body.suspended === false) {
      if (o.suspended) this.unsuspend(o);
    } else if (!o.suspended) this.suspend(o, 'admin');
    return { ok: true, suspended: !!o.suspended };
  }

  /**
   * A crash or error from the app: what went wrong and where, never what the student typed. The
   * newest 500 are kept for the admin to read.
   */
  clientError(u, body, ip) {
    if (!this.allow(`er:${ip}`, 30, 3_600_000, true) || !this.allow('er:all', 2000, 86_400_000, true)) return { ok: true };
    const data = {
      message: clean(body.message, 500),
      stack: clean(body.stack, 2000),
      where: clean(body.where, 120),
      platform: clean(body.platform, 20),
      version: clean(body.version, 20),
      account: u?.id || null,
    };
    if (!data.message) throw new HttpError(400, 'No error given');
    this.sql.exec('INSERT INTO errors (id, at, data) VALUES (?, ?, ?)', newId('e'), now(), JSON.stringify(data));
    this.sql.exec('DELETE FROM errors WHERE id NOT IN (SELECT id FROM errors ORDER BY at DESC LIMIT 500)');
    return { ok: true };
  }

  adminErrors(u) {
    if (!this.isAdmin(u)) throw new HttpError(403, 'Only the admin can do that.');
    return { errors: this.sql.exec('SELECT at, data FROM errors ORDER BY at DESC LIMIT 200').toArray().map((r) => ({ at: r.at, ...JSON.parse(r.data) })) };
  }

  adminReports(u) {
    if (!this.isAdmin(u)) throw new HttpError(403, 'Only the admin can do that.');
    const rows = this.sql.exec('SELECT id, at, by, about, data FROM reports ORDER BY at DESC LIMIT 100').toArray();
    return {
      reports: rows.map((r) => {
        const by = this.user(r.by);
        const about = this.user(r.about);
        return { id: r.id, at: r.at, ...JSON.parse(r.data), by: by ? this.pub(by, u) : null, about: about ? this.pub(about, u) : null };
      }),
    };
  }

  /** A message to the app owner, from the app or the support page. No account needed. */
  async contact(u, body, ip) {
    const message = clean(body.message, 4000);
    if (message.length < 5) throw new HttpError(400, 'Write a little more so we can help.');
    const email = clean(body.email, 254).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'That doesn’t look like an email address.');
    const owners = [...this.ownerEmails];
    if (!owners.length || !this.codesOn) throw new HttpError(503, 'Messages aren’t switched on yet.');
    if (!this.allow(`ct:${ip}`, 5, 3_600_000, true) || !this.allow('ct:all', 100, 86_400_000, true)) throw new HttpError(429, 'Too many messages. Try again later.');
    const who = u ? `${u.name} · ${u.university || 'no university'}${u.verified ? ' (verified)' : ''} · account ${u.id}` : 'not signed in';
    const text = `${message}\n\n—\nReply to: ${email || 'no email given'}\nUniCircle account: ${who}`;
    const sent = await sendMail(this.env, owners, `UniCircle message from ${u?.name || email || 'a visitor'}`, text, { replyTo: email || undefined });
    if (!sent) throw new HttpError(502, 'Couldn’t send that. Try again in a minute.');
    return { ok: true };
  }

  // -------------------------------------------------------------------------------------------
  // App Review sandbox

  /** The App Review login, when REVIEW_EMAIL and a 6-digit REVIEW_CODE are set. */
  get review() {
    const email = String(this.env.REVIEW_EMAIL || '').trim().toLowerCase();
    const code = String(this.env.REVIEW_CODE || '').trim();
    return email && /^\d{6}$/.test(code) ? { email, code } : null;
  }

  /** Two demo students only reviewers can meet: one asks to be friends, one has a room to fill. */
  ensureDemo(reviewer) {
    const next = new Date();
    next.setMonth(next.getMonth() + 1, 1);
    for (const d of DEMO) {
      const id = this.sql.exec('SELECT value FROM meta WHERE key = ?', d.key).toArray()[0]?.value;
      let o = id && this.user(id);
      if (!o) {
        o = this.remember({
          id: newId('u'),
          name: d.name,
          university: reviewer.university,
          course: d.course,
          year: d.year,
          color: COLORS[randomBytes(1)[0] % COLORS.length],
          tokenHash: hash(randomBytes(32).toString('base64url')),
          createdAt: now(),
          friends: new Set(),
          incoming: new Set(),
          outgoing: new Set(),
          convWith: new Set(),
          heardFrom: new Set(),
          blocked: new Set(),
          lastRead: {},
          flatmate: d.flatmate ? { ...d.flatmate, moveIn: next.toISOString(), updatedAt: now() } : null,
          demo: true,
          verified: { university: reviewer.university, domain: 'demo', at: now(), sandbox: true },
        });
        this.saveUser(o);
        this.sql.exec('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', d.key, o.id);
      }
      if (d.asks && !o.friends.has(reviewer.id) && !this.blocks(o, reviewer)) {
        o.outgoing.add(reviewer.id);
        reviewer.incoming.add(o.id);
        this.saveUser(o);
      }
    }
  }

  /** Demo students answer straight away, so a reviewer sees a conversation work. */
  demoReply(d, to) {
    if (!this.allow(`demo:${to.id}`, 10, 60_000)) return;
    const cid = convId(d.id, to.id);
    const m = {
      id: newId('m'),
      from: d.id,
      to: to.id,
      text: 'Thanks for your message! I’m a demo student for App Review, so this is an automatic reply.',
      at: now(),
      clientId: '',
    };
    this.saveMessage(cid, this.conv(cid), m);
    d.lastRead[cid] = m.at;
    to.convWith.add(d.id);
    to.heardFrom.add(d.id);
    this.saveUser(d);
    this.saveUser(to);
    this.push(to.id, { type: 'message', message: m, from: this.pub(d, to) });
  }

  // -------------------------------------------------------------------------------------------
  // Proving your university

  /** A fingerprint of a secret (an email address or a code) that can be compared but not read back. */
  mac(kind, v) {
    return createHmac('sha256', this.pepper).update(`${kind}:${v}`).digest('base64url');
  }

  /** One person, one account: jane+2@ is still jane@. The fingerprint stored for an email. */
  emailOwner(email) {
    const [local, domain] = String(email).split('@');
    return local && domain ? this.mac('email', `${local.split('+')[0]}@${domain}`) : '';
  }

  /** The app owner's own allowlisted emails (OWNER_EMAILS). They get in without a university email, as admin. */
  get ownerEmails() {
    return new Set(
      (this.env.OWNER_EMAILS || '')
        .toLowerCase()
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    );
  }

  async verifyStart(u, body, ip, devCodes) {
    if (!this.codesOn) throw new HttpError(503, 'Email codes aren’t switched on yet.');
    const email = clean(body.email, 254).toLowerCase();
    // An owner email is allowed in, as admin, at whatever university the account chose at sign-up;
    // everyone else must use their real university email.
    const admin = this.ownerEmails.has(email);
    // Apple's reviewers: a fixed code, no email, and a sandbox apart from every real student.
    const review = !admin && !!this.review && email === this.review.email;
    const theirs = UNI_DOMAINS[u.university] ? u.university : Object.keys(UNI_DOMAINS).find((k) => uniKey(k) === uniKey(u.university)) || u.university;
    const found = admin
      ? { university: theirs, domain: email.split('@')[1] || 'owner' }
      : review
        ? { university: theirs, domain: 'app-review' }
        : universityOfEmail(email);
    if (found.problem) {
      throw new HttpError(
        400,
        {
          'not-an-email': 'That doesn’t look like an email address.',
          alumni: 'Use your current student email, not an alumni one.',
          'unknown-ac-uk': 'We don’t recognise that university email. Check the address is right.',
          'not-a-university': 'Use your university email. It usually ends in .ac.uk.',
        }[found.problem],
      );
    }
    const owner = this.emailOwner(email);
    if (this.sql.exec('SELECT 1 FROM banned WHERE h = ?', owner).toArray().length) throw new HttpError(403, 'This email can’t be used on UniCircle.');
    if (!this.allow(`vs:${u.id}`, 5, 3_600_000, true) || !this.allow(`vsd:${u.id}`, 12, 86_400_000, true))
      throw new HttpError(429, 'Too many codes asked for. Try again in an hour.');
    if (!this.allow(`vip:${ip}`, 30, 3_600_000, true)) throw new HttpError(429, 'Too many codes asked for from here. Try again later.');
    if (!review && !this.allow(`vem:${owner}`, 3, 3_600_000, true)) throw new HttpError(429, 'We’ve already sent a few codes to that email. Check your inbox and junk folder, or try again in an hour.');
    let n;
    do n = randomBytes(4).readUInt32BE(0);
    while (n >= 4_294_000_000); // no number more likely than another
    const code = review ? this.review.code : String(n % 1_000_000).padStart(6, '0');
    const ticket = newId('v');
    u.pending = { ticket, code: this.mac('code', `${u.id}:${code}`), owner, university: found.university, domain: found.domain, until: Date.now() + CODE_MINUTES * 60_000, tries: 0, sandbox: review };
    this.saveUser(u);
    if (review) return { ok: true, university: found.university };
    if (devCodes) return { ok: true, university: found.university, devCode: code };
    const sent = await sendCode(this.env, email, code, found.university, admin);
    if (!sent) {
      const cur = this.user(u.id);
      if (cur?.pending?.ticket === ticket) {
        cur.pending = null;
        this.saveUser(cur);
      }
      throw new HttpError(502, 'Couldn’t send the email. Try again in a minute.');
    }
    return { ok: true, university: found.university };
  }

  verifyCheck(u, body) {
    const p = u.pending;
    if (!p || p.until < Date.now()) throw new HttpError(400, 'That code has run out. Ask for a new one.');
    if (!this.allow(`vc:${u.id}`, 15, 900_000, true)) throw new HttpError(429, 'Too many tries. Wait a few minutes.');
    const code = String(body.code ?? '').replace(/\D/g, '');
    p.tries += 1;
    const ok = code.length === 6 && timingSafeEqual(Buffer.from(this.mac('code', `${u.id}:${code}`)), Buffer.from(p.code));
    if (!ok) {
      if (p.tries >= CODE_TRIES) u.pending = null;
      this.saveUser(u);
      throw new HttpError(400, u.pending ? 'That code isn’t right. Check the email and try again.' : 'Too many wrong codes. Ask for a new one.');
    }
    // The email now belongs to this account. If another account had it, that one stops being verified.
    // (The App Review login is shared by reviewers' devices, so it isn't tied to one account.)
    if (!p.sandbox) {
      const before = this.sql.exec('SELECT uid FROM emails WHERE h = ?', p.owner).toArray()[0]?.uid;
      if (before && before !== u.id) {
        const old = this.user(before);
        // Signing in on another phone: this account was only just made, so take them to the account
        // that already owns the email, friends and messages included, rather than starting over.
        if (old && this.isEmpty(u)) return this.signInAs(u, old, p);
        if (old) {
          old.verified = null;
          this.saveUser(old);
          this.push(old.id, this.snapshot(old));
        }
      }
      this.sql.exec('DELETE FROM emails WHERE uid = ?', u.id);
      this.sql.exec('INSERT OR REPLACE INTO emails (h, uid) VALUES (?, ?)', p.owner, u.id);
    }
    this.adminIds = null;
    const moved = uniKey(u.university) !== uniKey(p.university);
    u.verified = { university: p.university, domain: p.domain, at: now(), ...(p.sandbox ? { sandbox: true } : {}) };
    u.university = p.university;
    u.pending = null;
    if (p.sandbox) this.ensureDemo(u);
    // Friend requests from another university fall away.
    for (const id of [...u.incoming, ...u.outgoing]) {
      const o = this.user(id);
      if (o && this.canMeet(u, o)) continue;
      u.incoming.delete(id);
      u.outgoing.delete(id);
      if (o) {
        o.incoming.delete(u.id);
        o.outgoing.delete(u.id);
        this.saveUser(o);
      }
    }
    this.saveUser(u);
    const snap = this.snapshot(u);
    this.push(u.id, snap);
    this.pushSocial(...u.friends, ...u.convWith);
    if (u.flatmate?.visible || moved) this.pushFlatmates();
    return snap;
  }

  /** Made on this phone moments ago, with nothing in it yet. */
  isEmpty(u) {
    return !u.friends.size && !u.convWith.size && !u.incoming.size && !u.outgoing.size && !u.blocked.size && !u.flatmate?.visible;
  }

  /**
   * The code proved they own the email, so this phone joins the account that already has it. The
   * empty account made during sign-up is deleted; the account's other phones stay signed in.
   */
  signInAs(fresh, old, p) {
    const token = randomBytes(32).toString('base64url');
    this.sql.exec('INSERT INTO devices (h, uid, at) VALUES (?, ?, ?)', hash(token), old.id, now());
    old.verified = { university: p.university, domain: p.domain, at: now() };
    old.university = p.university;
    old.pending = null;
    this.saveUser(old);
    fresh.pending = null;
    this.deleteMe(fresh, 4002);
    this.adminIds = null;
    const snap = this.snapshot(old);
    this.push(old.id, snap);
    return { ...snap, signedIn: { id: old.id, token } };
  }

  /** Everything the server holds about you (UK GDPR right of access). Messages are yours and theirs. */
  exportFor(u) {
    const names = (ids) => [...ids].map((id) => ({ id, name: this.user(id)?.name || 'Deleted account' }));
    const conversations = [...u.convWith].map((other) => ({
      with: { id: other, name: this.user(other)?.name || 'Deleted account' },
      messages: this.conv(convId(u.id, other)).msgs.map((m) => ({ at: m.at, from: m.from === u.id ? 'you' : 'them', text: m.text })),
    }));
    const reportsMade = this.sql
      .exec('SELECT at, about, data FROM reports WHERE by = ?', u.id)
      .toArray()
      .map((r) => ({ at: r.at, about: this.user(r.about)?.name || 'Deleted account', reason: JSON.parse(r.data).reason, note: JSON.parse(r.data).note || '' }));
    return {
      exported: now(),
      note: 'Your university email is not stored, only a keyed fingerprint of it, so it is not included.',
      account: { id: u.id, name: u.name, university: u.university, course: u.course, year: u.year, created: u.createdAt || null, lastOpened: u.seenAt || null, verified: u.verified || null, suspended: u.suspended || null },
      friends: names(u.friends),
      friendRequestsReceived: names(u.incoming),
      friendRequestsSent: names(u.outgoing),
      blocked: names(u.blocked),
      flatmateListing: u.flatmate || null,
      conversations,
      reportsMade,
      signedInPhones: this.sql.exec('SELECT at FROM devices WHERE uid = ?', u.id).toArray().length + 1,
      plan: this.planOf(u),
      aiUsage: this.sql.exec('SELECT month, kind, n FROM usage WHERE uid = ? ORDER BY month', u.id).toArray(),
      subscription: this.billingExport(u),
      studyBackup: this.syncExport(u),
      ...this.groupsExport(u),
      ...this.pushExport(u),
    };
  }

  send(u, msg) {
    const to = this.user(msg.to);
    const clientId = clean(msg.clientId, 64);
    if (!to || to.id === u.id) return { type: 'error', clientId, reason: 'no-such-user' };
    if (u.suspended) return { type: 'error', clientId, reason: 'suspended' };
    if (this.blocks(u, to) || to.suspended) return { type: 'error', clientId, reason: 'blocked' };
    if (!this.canMeet(u, to)) return { type: 'error', clientId, reason: this.circleOf(u) ? 'other-uni' : 'verify' };
    if (!this.canMessage(u, to)) return { type: 'error', clientId, reason: 'not-friends' };
    const text = withoutSlurs(clean(typeof msg.text === 'string' ? msg.text.replace(/\n{3,}/g, '\n\n') : '', 2000));
    if (!text) return { type: 'error', clientId, reason: 'empty' };
    if (!this.allow(`msg:${u.id}`, 30, 10_000)) return { type: 'error', clientId, reason: 'slow-down' };
    const cid = convId(u.id, to.id);
    const c = this.conv(cid);
    // A resend after a dropped connection: answer with the message already stored.
    const dup = clientId && c.msgs.slice(-50).find((m) => m.from === u.id && m.clientId === clientId);
    if (dup) return { type: 'ack', clientId, message: dup };
    const m = { id: newId('m'), from: u.id, to: to.id, text, at: now(), clientId };
    this.saveMessage(cid, c, m);
    u.lastRead[cid] = m.at; // you've read your own message
    u.convWith.add(to.id);
    const first = !to.convWith.has(u.id) || !to.heardFrom.has(u.id);
    to.convWith.add(u.id);
    to.heardFrom.add(u.id);
    this.push(to.id, { type: 'message', message: m, from: this.pub(u, to) });
    this.push(u.id, { type: 'message', message: m, from: this.pub(to, u) }); // your other devices
    this.notifyMessage(u, to, text);
    this.saveUser(u);
    if (first) this.saveUser(to);
    if (to.demo) this.demoReply(to, u);
    return { type: 'ack', clientId, message: m };
  }

  markRead(u, other) {
    if (!u.convWith.has(other)) return;
    const cid = convId(u.id, other);
    const last = this.conv(cid).msgs.at(-1);
    if (!last || u.lastRead[cid] === last.at) return;
    u.lastRead[cid] = last.at;
    this.saveUser(u);
  }

  // -------------------------------------------------------------------------------------------
  // HTTP

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (path === '/ws') {
      if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return reply(426, { error: 'Expected a WebSocket' });
      const { 0: client, 1: server } = new WebSocketPair();
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ uid: null, at: Date.now() });
      this.sweep();
      return new Response(null, { status: 101, webSocket: client });
    }

    try {
      const bearer = /^Bearer (.+)$/.exec(request.headers.get('Authorization') || '');
      // Recordings come as raw audio, not JSON.
      if (path === '/api/ai/transcribe' && method === 'POST') {
        const u = bearer && this.userByToken(bearer[1]);
        if (!u) throw new HttpError(401, 'Not signed in');
        return await this.aiTranscribe(u, request, url);
      }
      if (path === '/api/diag/ai' && method === 'POST' && url.searchParams.get('task') === 'transcribe') return await this.aiDiag(request, url, null);
      // Stripe signs the exact bytes it sends.
      if (path === '/api/billing/webhook' && method === 'POST') return reply(200, await this.stripeWebhook(request));
      // Read the body first: everything after this runs without pausing, so nothing can change in between.
      // (AI routes then wait for the AI, but their allowance is taken before they do.)
      let body = {};
      if (method === 'POST' || method === 'PUT') {
        const text = await request.text();
        const max = path === '/api/sync/push' ? 1_200_000 : path.startsWith('/api/ai/') || path === '/api/diag/ai' ? 600_000 : 64_000;
        if (text.length > max) throw new HttpError(413, 'Too large');
        try {
          body = text ? JSON.parse(text) : {};
        } catch {
          throw new HttpError(400, 'Invalid JSON');
        }
        if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid JSON');
      }
      // Opening the app counts as using the account, before old data is cleared out.
      const opener = bearer && this.userByToken(bearer[1]);
      if (opener) this.touch(opener);
      this.sweep();
      this.purgeOld();
      if (path === '/api/register' && method === 'POST') {
        const ip = request.headers.get('CF-Connecting-IP') || '';
        if (!this.allow(`reg:${ip}`, 20, 3_600_000, true)) throw new HttpError(429, 'Too many new accounts from here. Try again later.');
        return reply(200, this.register(body));
      }
      if (path === '/api/contact' && method === 'POST') {
        return reply(200, await this.contact((bearer && this.userByToken(bearer[1])) || null, body, request.headers.get('CF-Connecting-IP') || ''));
      }
      if (path === '/api/diag/ai' && method === 'POST') return reply(200, await this.aiDiag(request, url, body));
      if (path === '/api/client-error' && method === 'POST') {
        return reply(200, this.clientError((bearer && this.userByToken(bearer[1])) || null, body, request.headers.get('CF-Connecting-IP') || ''));
      }
      const u = bearer && this.userByToken(bearer[1]);
      if (!u) throw new HttpError(401, 'Not signed in');
      if (path === '/api/me' && method === 'GET') return reply(200, this.snapshot(u));
      if (path === '/api/me' && method === 'PUT') return reply(200, this.updateMe(u, body));
      if (path === '/api/me' && method === 'DELETE') {
        await this.cancelBeforeDelete(u);
        const fresh = this.user(u.id);
        if (!fresh) throw new HttpError(401, 'Not signed in');
        return reply(200, this.deleteMe(fresh));
      }
      if (path === '/api/me/export' && method === 'GET') return reply(200, this.exportFor(u));
      if (path === '/api/people' && method === 'GET') return reply(200, this.people(u, url.searchParams.get('q')));
      const fr = /^\/api\/friends\/(request|accept|decline|cancel|remove)$/.exec(path);
      if (fr && method === 'POST') return reply(200, this.friends(u, fr[1], String(body.id || '')));
      if (path === '/api/flatmate' && method === 'PUT') return reply(200, this.setFlatmate(u, body));
      if (path === '/api/verify/start' && method === 'POST') {
        // Test codes come back in the reply only on a computer running the server itself.
        const local = this.env.DEV_CODES === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
        return reply(200, await this.verifyStart(u, body, request.headers.get('CF-Connecting-IP') || '', local));
      }
      if (path === '/api/verify/check' && method === 'POST') return reply(200, this.verifyCheck(u, body));
      if (path === '/api/block' && method === 'POST') return reply(200, this.block(u, body));
      if (path === '/api/report' && method === 'POST') return reply(200, await this.report(u, body));
      if (path === '/api/admin/suspend' && method === 'POST') return reply(200, this.adminSuspend(u, body));
      if (path === '/api/admin/reports' && method === 'GET') return reply(200, this.adminReports(u));
      if (path === '/api/admin/errors' && method === 'GET') return reply(200, this.adminErrors(u));
      if (path === '/api/plan' && method === 'GET') return reply(200, this.planInfo(u));
      if (path === '/api/calendar/fetch' && method === 'POST') return reply(200, await this.fetchCalendar(u, body));
      if (path === '/api/push' && method === 'GET') return reply(200, await this.pushView(u));
      if (path === '/api/push/subscribe' && method === 'POST') return reply(200, await this.pushSubscribe(u, body));
      if (path === '/api/push/unsubscribe' && method === 'POST') return reply(200, await this.pushUnsubscribe(u, body));
      if (path === '/api/push/prefs' && method === 'PUT') return reply(200, this.setPushPrefs(u, body));
      if (path === '/api/push/reminders' && method === 'PUT') return reply(200, this.setPushReminders(u, body));
      if (path === '/api/push/test' && method === 'POST') return reply(200, await this.pushTest(u));
      if (path === '/api/groups' && method === 'GET') return reply(200, this.groupsView(u));
      if (path === '/api/groups' && method === 'POST') return reply(200, this.createGroup(u, body));
      if (path === '/api/groups/join' && method === 'POST') return reply(200, this.joinByCode(u, body));
      const gr = /^\/api\/groups\/(g_[A-Za-z0-9_-]{6,20})(?:\/(join|leave|messages|read|mute|code|remove|report))?(?:\/(m_[A-Za-z0-9_-]{6,20}))?$/.exec(path);
      if (gr) {
        const [, gid, act, mid] = gr;
        if (!act && method === 'GET') return reply(200, this.groupDetail(u, gid));
        if (!act && method === 'PUT') return reply(200, this.editGroup(u, gid, body));
        if (!act && method === 'DELETE') return reply(200, this.deleteGroup(u, gid));
        if (act === 'messages' && mid && method === 'DELETE') return reply(200, this.deleteGroupMessage(u, gid, mid));
        if (act === 'messages' && !mid && method === 'POST') return reply(200, this.sendToGroup(u, gid, body));
        if (!mid && method === 'POST') {
          if (act === 'join') return reply(200, this.joinGroup(u, gid));
          if (act === 'leave') return reply(200, this.leaveGroup(u, gid));
          if (act === 'read') return reply(200, this.markGroupRead(u, gid));
          if (act === 'mute') return reply(200, this.setMuted(u, gid, !!body.muted));
          if (act === 'code') return reply(200, this.newGroupCode(u, gid));
          if (act === 'remove') return reply(200, this.removeFromGroup(u, gid, body));
          if (act === 'report') return reply(200, await this.reportInGroup(u, gid, body));
        }
      }
      if (path === '/api/sync/push' && method === 'POST') return reply(200, this.syncPush(u, body));
      if (path === '/api/sync/pull' && method === 'POST') return reply(200, this.syncPull(u, body));
      if (path === '/api/billing/checkout' && method === 'POST') return reply(200, await this.checkout(u, body));
      if (path === '/api/billing/sync' && method === 'POST') return reply(200, await this.syncBilling(u));
      if (path === '/api/billing/cancel' && method === 'POST') return reply(200, await this.setCancel(u, true));
      if (path === '/api/billing/resume' && method === 'POST') return reply(200, await this.setCancel(u, false));
      if (path === '/api/billing/portal' && method === 'POST') return reply(200, await this.portal(u, body));
      const ai = /^\/api\/ai\/([a-zA-Z]+)$/.exec(path);
      if (ai && method === 'POST') return reply(200, await this.aiRun(u, ai[1], body));
      throw new HttpError(404, 'Not found');
    } catch (e) {
      if (e instanceof HttpError) return reply(e.status, { error: e.message, ...(e.code ? { code: e.code } : {}) });
      console.error(e);
      return reply(500, { error: 'Something went wrong' });
    }
  }

  // -------------------------------------------------------------------------------------------
  // WebSocket

  async webSocketMessage(ws, raw) {
    // A full 2,000-character message with every character escaped stays well under this.
    if (typeof raw !== 'string' || raw.length > 32_000) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    this.seen.set(ws, Date.now());
    if (msg.type === 'ping') return ws.send('{"type":"pong"}');
    const a = ws.deserializeAttachment() || {};
    if (!a.uid) {
      if (msg.type !== 'auth') return;
      const u = this.userByToken(String(msg.token || ''));
      if (!u) return ws.close(4001, 'unknown');
      const first = !this.online(u.id);
      ws.serializeAttachment({ uid: u.id, at: Date.now() });
      this.addSocket(u.id, ws);
      this.touch(u);
      ws.send(JSON.stringify(this.snapshot(u)));
      if (first) this.pushPresence(u, true);
      this.sweep();
      // Check for dead connections every minute while anyone is connected.
      await this.wakeAt(Date.now() + SWEEP_EVERY);
      return;
    }
    const u = this.user(a.uid);
    if (!u) return ws.close(4001, 'deleted');
    if (msg.type === 'send') ws.send(JSON.stringify(this.send(u, msg)));
    else if (msg.type === 'read') this.markRead(u, String(msg.with || ''));
    else if (msg.type === 'gread') this.markGroupRead(u, String(msg.id || ''));
    // The app went to the background (or came back): notifications are sent while it's away.
    else if (msg.type === 'away') ws.serializeAttachment({ ...a, away: !!msg.away });
  }

  async webSocketClose(ws) {
    try {
      ws.close(1000, 'bye');
    } catch {}
    this.drop(ws);
  }

  async webSocketError(ws) {
    this.drop(ws);
  }
}

Object.assign(Hub.prototype, aiMethods, billingMethods, syncMethods, groupMethods, retentionMethods, pushMethods, calendarMethods);
