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
 *   POST   /api/verify/check      { code }    -> snapshot, now verified
 *
 * Students only ever meet students at their own university. Once email codes are switched on (an
 * email key is set, see sendCode), that means a university proved by a code sent to the student's
 * university email: until then they can't search, add friends, message or see flatmate listings.
 * Before email codes are switched on, students are kept to the university they said they're at.
 *
 * WebSocket /ws. Client sends { type: 'auth', token } first, then:
 *   { type: 'send', to, text, clientId }  -> { type: 'ack', clientId, message } (or 'error')
 *   { type: 'read', with }                 marks a conversation read
 *   { type: 'ping' }                       -> { type: 'pong' }
 * Server pushes: snapshot, message, social, flatmates, presence.
 */
import { DurableObject } from 'cloudflare:workers';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { UNI_DOMAINS, universityOfEmail } from './universities.js';

const COLORS = ['#3D5BFF', '#7B6CF6', '#1FA38A', '#E07A5F', '#D4A72C', '#C2569B', '#2B8FD6', '#5E6A8F'];
const KEEP = 1000; // messages kept per conversation
const RECENT = 200; // most recent messages sent per conversation on connect (and kept in memory)
const STALE = 75_000; // a connection silent this long (three missed pings) is treated as gone
const SWEEP_EVERY = 60_000;

const hash = (t) => createHash('sha256').update(t).digest('hex');
const newId = (p) => `${p}_${randomBytes(9).toString('base64url')}`;
const convId = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const now = () => new Date().toISOString();
/** A university name in one form for comparing: "The University of Law" and "university of law" match. */
const uniKey = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const CODE_MINUTES = 15;
const CODE_TRIES = 5;

/** Trim, drop control characters (new lines and tabs stay), cap the length without splitting an emoji. */
function clean(v, max) {
  if (typeof v !== 'string') return '';
  const s = v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return (/[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut).trimEnd();
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};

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

const SETS = ['friends', 'incoming', 'outgoing', 'convWith', 'heardFrom'];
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

function me(u) {
  return { id: u.id, name: u.name, university: u.university, course: u.course, year: u.year, color: u.color, verified: !!u.verified };
}

function listingOf(u) {
  const f = u.flatmate;
  if (!f || !f.visible) return null;
  return { ...f, id: `fm_${u.id}`, personId: u.id, verified: !!u.verified, postedAt: f.updatedAt || u.createdAt };
}

/** Sends the code by email. Returns false if it couldn't be sent. */
async function sendCode(env, to, code, university) {
  const subject = `Your UniCircle code: ${code}`;
  const text = `Your UniCircle code is ${code}\n\nEnter it in the app to confirm you study at ${university}. It works for ${CODE_MINUTES} minutes.\n\nIf you didn't ask for this, you can ignore this email.`;
  const html =
    `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#141B34">` +
    `<p style="font-size:15px;margin:0 0 16px">Your UniCircle code is</p>` +
    `<p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:0 0 16px">${code}</p>` +
    `<p style="font-size:15px;line-height:1.5;margin:0 0 16px">Enter it in the app to confirm you study at ${university}. It works for ${CODE_MINUTES} minutes.</p>` +
    `<p style="font-size:13px;color:#6B7089;margin:0">If you didn't ask for this, you can ignore this email.</p></div>`;
  try {
    if (env.RESEND_KEY) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.EMAIL_FROM || 'UniCircle <onboarding@resend.dev>', to: [to], subject, text, html }),
      });
      if (!r.ok) console.error('resend', r.status, (await r.text()).slice(0, 300));
      return r.ok;
    }
    if (env.BREVO_KEY) {
      const headers = { 'api-key': env.BREVO_KEY, 'Content-Type': 'application/json', Accept: 'application/json' };
      let from = env.EMAIL_FROM || '';
      if (!from) {
        // The sender address confirmed when the Brevo account was made.
        const r = await fetch('https://api.brevo.com/v3/senders', { headers });
        const list = r.ok ? (await r.json()).senders || [] : [];
        from = (list.find((x) => x.active) || list[0] || {}).email || '';
      }
      const m = /^(.*?)\s*<([^>]+)>$/.exec(from);
      const sender = m ? { name: m[1] || 'UniCircle', email: m[2] } : { name: 'UniCircle', email: from };
      if (!sender.email) return false;
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ sender, to: [{ email: to }], subject, textContent: text, htmlContent: html }),
      });
      if (!r.ok) console.error('brevo', r.status, (await r.text()).slice(0, 300));
      return r.ok;
    }
  } catch (e) {
    console.error('email', e);
  }
  return false;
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
    `);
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
    return row ? this.remember(fromStored(JSON.parse(row.data))) : null;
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
    for (const [k, v] of this.buckets) if (!v.some((x) => t - x < 3_600_000)) this.buckets.delete(k);
    if (this.ctx.getWebSockets().length) await this.ctx.storage.setAlarm(t + SWEEP_EVERY);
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
      online: this.online(u.id),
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
    if (u.verified) return uniKey(u.verified.university);
    return this.codesOn ? '' : uniKey(u.university);
  }

  sameCircle(a, b) {
    const k = this.circleOf(a);
    return !!k && k === this.circleOf(b);
  }

  /** Why two students can't connect, in words for the app. */
  notSameCircle(u) {
    return this.circleOf(u) ? 'You can only connect with students at your university.' : 'Confirm your university email first.';
  }

  flatmatesFor(viewer, owners = this.listers()) {
    const list = [];
    const people = [];
    for (const u of owners) {
      if (u.id === viewer.id || !this.sameCircle(viewer, u)) continue;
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
    const ids = new Set([...u.friends, ...u.incoming, ...u.outgoing, ...u.convWith]);
    return {
      people: [...ids].map((id) => this.user(id)).filter(Boolean).map((x) => this.pub(x, u)),
      friends: [...u.friends],
      incoming: [...u.incoming],
      outgoing: [...u.outgoing],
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
    return { type: 'snapshot', me: me(u), codesOn: this.codesOn, ...this.socialFor(u), threads: this.threadsFor(u), flatmates: this.flatmatesFor(u) };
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
      lastRead: {},
      flatmate: null,
    });
    this.saveUser(u);
    return { token, me: me(u) };
  }

  updateMe(u, body) {
    for (const [k, max] of [['name', 60], ['university', 100], ['course', 100], ['year', 40]]) {
      if (typeof body[k] === 'string') {
        const v = clean(body[k], max);
        if (k !== 'name' || v) u[k] = v;
      }
    }
    // Moving to another university needs a code from that university's email.
    let moved = false;
    if (u.verified && uniKey(u.university) !== uniKey(u.verified.university)) {
      this.sql.exec('DELETE FROM emails WHERE uid = ?', u.id);
      u.verified = null;
      moved = true;
    }
    this.saveUser(u);
    if (moved) this.push(u.id, this.snapshot(u));
    this.pushSocial(...u.friends, ...u.incoming, ...u.outgoing, ...u.convWith);
    if (u.flatmate?.visible) this.pushFlatmates();
    return { me: me(u) };
  }

  deleteMe(u) {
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
    this.users.delete(u.id);
    this.byToken.delete(u.tokenHash);
    for (const ws of this.sockets.get(u.id) || []) {
      this.seen.delete(ws);
      try {
        ws.close(4001, 'deleted');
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
    if ((action === 'request' || action === 'accept') && !this.sameCircle(u, o)) throw new HttpError(403, this.notSameCircle(u));
    if (action === 'request') {
      if (u.friends.has(id)) return { ok: true };
      if (u.incoming.has(id)) return this.friends(u, 'accept', id); // they already asked you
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
    return { ok: true };
  }

  /** Students at your own university only. */
  people(u, q) {
    if (!this.circleOf(u)) return { people: [], locked: true };
    const query = clean(q || '', 60).toLowerCase();
    const course = (u.course || '').toLowerCase();
    const mutual = (o) => [...o.friends].filter((f) => u.friends.has(f)).length;
    const list = this.allUsers()
      .filter((o) => o.id !== u.id && this.sameCircle(u, o))
      .filter((o) => !query || `${o.name} ${o.course}`.toLowerCase().includes(query))
      .map((o) => ({ o, score: mutual(o) * 4 + (course && o.course.toLowerCase() === course ? 1 : 0) }))
      .sort((a, b) => b.score - a.score || b.o.createdAt.localeCompare(a.o.createdAt))
      .slice(0, 40);
    return { people: list.map(({ o }) => this.pub(o, u)) };
  }

  setFlatmate(u, body) {
    const p = body.profile;
    if (p !== null && (typeof p !== 'object' || Array.isArray(p) || JSON.stringify(p).length > 8000)) throw new HttpError(400, 'Invalid profile');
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
  // Proving your university

  /** A fingerprint of a secret (an email address or a code) that can be compared but not read back. */
  mac(kind, v) {
    return createHmac('sha256', this.pepper).update(`${kind}:${v}`).digest('base64url');
  }

  /** The app owner's own allowlisted emails (OWNER_EMAILS). They get in without a university email. */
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
    // An owner email is allowed in as whatever university the account chose at sign-up; everyone
    // else must use their real university email.
    const found = this.ownerEmails.has(email)
      ? { university: UNI_DOMAINS[u.university] ? u.university : Object.keys(UNI_DOMAINS).find((k) => uniKey(k) === uniKey(u.university)) || u.university, domain: email.split('@')[1] || 'owner' }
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
    // One person, one account: jane+2@ is still jane@.
    const [local, domain] = email.split('@');
    const owner = this.mac('email', `${local.split('+')[0]}@${domain}`);
    if (!this.allow(`vs:${u.id}`, 5, 3_600_000, true) || !this.allow(`vsd:${u.id}`, 12, 86_400_000, true))
      throw new HttpError(429, 'Too many codes asked for. Try again in an hour.');
    if (!this.allow(`vip:${ip}`, 30, 3_600_000, true)) throw new HttpError(429, 'Too many codes asked for from here. Try again later.');
    if (!this.allow(`vem:${owner}`, 3, 3_600_000, true)) throw new HttpError(429, 'We’ve already sent a few codes to that email. Check your inbox and junk folder, or try again in an hour.');
    let n;
    do n = randomBytes(4).readUInt32BE(0);
    while (n >= 4_294_000_000); // no number more likely than another
    const code = String(n % 1_000_000).padStart(6, '0');
    const ticket = newId('v');
    u.pending = { ticket, code: this.mac('code', `${u.id}:${code}`), owner, university: found.university, domain: found.domain, until: Date.now() + CODE_MINUTES * 60_000, tries: 0 };
    this.saveUser(u);
    if (devCodes) return { ok: true, university: found.university, devCode: code };
    const sent = await sendCode(this.env, email, code, found.university);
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
    const before = this.sql.exec('SELECT uid FROM emails WHERE h = ?', p.owner).toArray()[0]?.uid;
    if (before && before !== u.id) {
      const old = this.user(before);
      if (old) {
        old.verified = null;
        this.saveUser(old);
        this.push(old.id, this.snapshot(old));
      }
    }
    this.sql.exec('DELETE FROM emails WHERE uid = ?', u.id);
    this.sql.exec('INSERT OR REPLACE INTO emails (h, uid) VALUES (?, ?)', p.owner, u.id);
    const moved = uniKey(u.university) !== uniKey(p.university);
    u.verified = { university: p.university, domain: p.domain, at: now() };
    u.university = p.university;
    u.pending = null;
    // Friend requests from another university fall away.
    for (const id of [...u.incoming, ...u.outgoing]) {
      const o = this.user(id);
      if (o && this.sameCircle(u, o)) continue;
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

  send(u, msg) {
    const to = this.user(msg.to);
    const clientId = clean(msg.clientId, 64);
    if (!to || to.id === u.id) return { type: 'error', clientId, reason: 'no-such-user' };
    if (!this.sameCircle(u, to)) return { type: 'error', clientId, reason: this.circleOf(u) ? 'other-uni' : 'verify' };
    if (!this.canMessage(u, to)) return { type: 'error', clientId, reason: 'not-friends' };
    const text = clean(typeof msg.text === 'string' ? msg.text.replace(/\n{3,}/g, '\n\n') : '', 2000);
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
    this.saveUser(u);
    if (first) this.saveUser(to);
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
      // Read the body first: everything after this runs without pausing, so nothing can change in between.
      let body = {};
      if (method === 'POST' || method === 'PUT') {
        const text = await request.text();
        if (text.length > 64_000) throw new HttpError(413, 'Too large');
        try {
          body = text ? JSON.parse(text) : {};
        } catch {
          throw new HttpError(400, 'Invalid JSON');
        }
        if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid JSON');
      }
      this.sweep();
      if (path === '/api/register' && method === 'POST') {
        const ip = request.headers.get('CF-Connecting-IP') || '';
        if (!this.allow(`reg:${ip}`, 20, 3_600_000, true)) throw new HttpError(429, 'Too many new accounts from here. Try again later.');
        return reply(200, this.register(body));
      }
      const m = /^Bearer (.+)$/.exec(request.headers.get('Authorization') || '');
      const u = m && this.userByToken(m[1]);
      if (!u) throw new HttpError(401, 'Not signed in');
      if (path === '/api/me' && method === 'GET') return reply(200, this.snapshot(u));
      if (path === '/api/me' && method === 'PUT') return reply(200, this.updateMe(u, body));
      if (path === '/api/me' && method === 'DELETE') return reply(200, this.deleteMe(u));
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
      throw new HttpError(404, 'Not found');
    } catch (e) {
      if (e instanceof HttpError) return reply(e.status, { error: e.message });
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
      ws.send(JSON.stringify(this.snapshot(u)));
      if (first) this.pushPresence(u, true);
      this.sweep();
      // Check for dead connections every minute while anyone is connected.
      if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + SWEEP_EVERY);
      return;
    }
    const u = this.user(a.uid);
    if (!u) return ws.close(4001, 'deleted');
    if (msg.type === 'send') ws.send(JSON.stringify(this.send(u, msg)));
    else if (msg.type === 'read') this.markRead(u, String(msg.with || ''));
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
