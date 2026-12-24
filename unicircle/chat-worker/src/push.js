/**
 * The Hub's notifications part. Two kinds of device:
 *   - web: the web app (added to an iPhone's Home Screen, or a browser). Standard web push: each
 *     notification is encrypted for that one device (RFC 8291), so the push service can't read it.
 *   - expo: the iPhone and Android apps, through Expo's push service.
 *
 * A notification goes out only when nobody is looking at the app (no open connection, or the app
 * is in the background), only for what that person has switched on, never from someone they've
 * blocked or who blocked them, and never for muted groups.
 *
 *   GET  /api/push               -> { key, prefs, devices }
 *   POST /api/push/subscribe     { kind: 'web', endpoint, keys: { p256dh, auth } } | { kind: 'expo', token }
 *   POST /api/push/unsubscribe   { endpoint } | { token }
 *   PUT  /api/push/prefs         { messages?, groups?, friends?, deadlines?, classes?, focus?, study?, money?, preview? }
 *   PUT  /api/push/reminders     { items: [{ id, at, title, body?, url? }] }   (the web app's deadline, class, focus timer, study and money reminders)
 *   POST /api/push/test          -> { sent, failed }
 *
 * Sending happens in the Hub's alarm, at most BATCH requests at a time, so a busy group never
 * goes over the free plan's limit on outgoing requests.
 */
import { Buffer } from 'node:buffer';
import { HttpError, clean } from './util.js';

export const PUSH_SCHEMA = `
  CREATE TABLE IF NOT EXISTS push_sub (endpoint TEXT PRIMARY KEY, uid TEXT NOT NULL, kind TEXT NOT NULL, p256dh TEXT, auth TEXT, added INTEGER NOT NULL, fails INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS push_sub_uid ON push_sub (uid);
  CREATE TABLE IF NOT EXISTS push_due (uid TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, url TEXT NOT NULL, PRIMARY KEY (uid, id)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS push_due_at ON push_due (at);
  CREATE TABLE IF NOT EXISTS push_out (n INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL);
`;

export const PUSH_PREFS = ['messages', 'groups', 'friends', 'deadlines', 'classes', 'focus', 'study', 'money', 'preview'];
/** Off until someone switches it on; everything else starts on. */
const PUSH_ASKED = new Set(['money']);
const DEVICES_MAX = 10;
const REMINDERS_MAX = 100;
const BATCH = 40;
const DAY = 86_400_000;
// Who the push services can contact if something goes wrong (required by Apple and others).
const CONTACT = 'https://unicircle-fpnq.onrender.com';
// Push services only: the server never posts to any other address a phone sends it.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];
const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/;
const EXPO_URL = 'https://exp.host/--/api/v2/push/send';
// An address inside the app: one slash, then letters, numbers, slashes, dashes and underscores.
const APP_PATH = /^\/(?!\/)[A-Za-z0-9/_-]{0,120}$/;

const enc = new TextEncoder();
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const unb64u = (s) => new Uint8Array(Buffer.from(String(s || ''), 'base64url'));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
};
const topic = (tag) => String(tag || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
const short = (s, n = 180) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** RFC 8291 (aes128gcm): `text` encrypted so only the device holding the subscription's keys can read it. */
export async function encryptPush(text, p256dh, auth) {
  const ua = unb64u(p256dh);
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, pair.privateKey, 256));
  const ikm = await hkdf(unb64u(auth), shared, concat(enc.encode('WebPush: info\0'), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(enc.encode(text), new Uint8Array([2]))));
  const head = new Uint8Array(21);
  head.set(salt);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = as.length;
  return concat(head, as, sealed);
}

export const pushMethods = {
  // ---------------------------------------------------------------------------------------------
  // Keys

  /** The server's own push key pair (VAPID), made once and kept with the rest of the data. */
  async vapid() {
    if (this.vapidCache) return this.vapidCache;
    const read = () => this.sql.exec("SELECT value FROM meta WHERE key = 'vapid'").toArray()[0];
    if (!read()) {
      const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      const made = { jwk: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)) };
      // Two requests can both get here: whichever was stored first is kept.
      this.sql.exec("INSERT OR IGNORE INTO meta (key, value) VALUES ('vapid', ?)", JSON.stringify(made));
    }
    const v = JSON.parse(read().value);
    const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    this.vapidCache ||= { key, pub: v.pub, jwts: new Map() };
    return this.vapidCache;
  },

  /** The signed note that proves a notification comes from this server (a JWT, valid 12 hours). */
  async vapidAuth(endpoint) {
    const v = await this.vapid();
    const aud = new URL(endpoint).origin;
    const hit = v.jwts.get(aud);
    if (hit && hit.until > Date.now() + 600_000) return hit.header;
    const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
    const data = `${b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))}.${b64u(enc.encode(JSON.stringify({ aud, exp, sub: CONTACT })))}`;
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.key, enc.encode(data));
    const header = `vapid t=${data}.${b64u(sig)}, k=${v.pub}`;
    v.jwts.set(aud, { header, until: exp * 1000 });
    return header;
  },

  // ---------------------------------------------------------------------------------------------
  // Settings and devices

  pushPrefs(u) {
    const p = u.notify || {};
    return Object.fromEntries(PUSH_PREFS.map((k) => [k, PUSH_ASKED.has(k) ? p[k] === true : p[k] !== false]));
  },

  pushDevices(uid) {
    return this.sql.exec('SELECT COUNT(*) AS n FROM push_sub WHERE uid = ?', uid).one().n;
  },

  async pushView(u) {
    return { key: (await this.vapid()).pub, prefs: this.pushPrefs(u), devices: this.pushDevices(u.id) };
  },

  setPushPrefs(u, body) {
    if (!this.allow(`ppref:${u.id}`, 120, 3_600_000)) throw new HttpError(429, 'Too many changes. Try again later.');
    const next = { ...(u.notify || {}) };
    for (const k of PUSH_PREFS) if (typeof body?.[k] === 'boolean') next[k] = body[k];
    u.notify = next;
    this.saveUser(u);
    return { prefs: this.pushPrefs(u) };
  },

  pushEndpointOk(raw) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      return false;
    }
    if (raw.length > 1024 || url.username || url.password) return false;
    // Tests point at a stand-in push service on this computer; never set on the real server.
    const tests = String(this.env?.PUSH_TEST_ORIGINS || '').split(',').filter(Boolean);
    if (tests.includes(url.origin)) return true;
    return url.protocol === 'https:' && (!url.port || url.port === '443') && PUSH_HOSTS.some((r) => r.test(url.hostname));
  },

  async pushSubscribe(u, body) {
    if (!this.allow(`psub:${u.id}`, 30, 3_600_000, true)) throw new HttpError(429, 'Too many tries. Try again later.');
    let endpoint;
    let p256dh = null;
    let auth = null;
    let kind;
    if (body?.kind === 'expo') {
      const token = String(body.token || '');
      if (!EXPO_TOKEN.test(token)) throw new HttpError(400, 'This device can’t get notifications.', 'bad-device');
      kind = 'expo';
      endpoint = `expo:${token}`;
    } else {
      kind = 'web';
      endpoint = String(body?.endpoint || '');
      p256dh = String(body?.keys?.p256dh || '');
      auth = String(body?.keys?.auth || '');
      const k = unb64u(p256dh);
      let good = this.pushEndpointOk(endpoint) && k.length === 65 && k[0] === 4 && unb64u(auth).length === 16;
      if (good) {
        try {
          await crypto.subtle.importKey('raw', k, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
        } catch {
          good = false;
        }
      }
      if (!good) throw new HttpError(400, 'This browser can’t get notifications from UniCircle.', 'bad-device');
    }
    // One device, one account: signing in to another account on it moves its notifications there.
    this.sql.exec(
      'INSERT INTO push_sub (endpoint, uid, kind, p256dh, auth, added, fails) VALUES (?, ?, ?, ?, ?, ?, 0) ON CONFLICT (endpoint) DO UPDATE SET uid = excluded.uid, p256dh = excluded.p256dh, auth = excluded.auth, added = excluded.added, fails = 0',
      endpoint,
      u.id,
      kind,
      p256dh,
      auth,
      Date.now(),
    );
    for (const r of this.sql.exec('SELECT endpoint FROM push_sub WHERE uid = ? ORDER BY added DESC LIMIT -1 OFFSET ?', u.id, DEVICES_MAX).toArray()) {
      this.sql.exec('DELETE FROM push_sub WHERE endpoint = ?', r.endpoint);
    }
    return this.pushView(u);
  },

  async pushUnsubscribe(u, body) {
    const endpoint = body?.token ? `expo:${String(body.token)}` : String(body?.endpoint || '');
    this.sql.exec('DELETE FROM push_sub WHERE endpoint = ? AND uid = ?', endpoint, u.id);
    return this.pushView(u);
  },

  /** The web app's next reminders: deadlines, classes, focus timer, study and money (the phone apps set their own on the phone). */
  setPushReminders(u, body) {
    if (!this.allow(`prem:${u.id}`, 120, 3_600_000)) throw new HttpError(429, 'Too many changes. Try again later.');
    const items = Array.isArray(body?.items) ? body.items : null;
    if (!items || items.length > REMINDERS_MAX) throw new HttpError(400, 'Invalid reminders.');
    const t = Date.now();
    const rows = [];
    for (const x of items) {
      const id = clean(x?.id, 80);
      const at = Number(x?.at);
      const title = clean(x?.title, 120);
      const text = clean(x?.body || '', 200);
      const url = typeof x?.url === 'string' && APP_PATH.test(x.url) ? x.url : '/';
      // Ones already past, or more than two months away, are left out.
      if (!id || !title || !(at > t) || at > t + 62 * DAY) continue;
      // Money stays on the phone: a money reminder can say when, never how much.
      if (id.startsWith('m:') && /[£$€\d]/.test(title + text)) continue;
      rows.push([id, at, title, text, url]);
    }
    this.sql.exec('DELETE FROM push_due WHERE uid = ?', u.id);
    for (const r of rows) this.sql.exec('INSERT OR REPLACE INTO push_due (uid, id, at, title, body, url) VALUES (?, ?, ?, ?, ?, ?)', u.id, ...r);
    if (rows.length) this.wakeAt(Math.min(...rows.map((r) => r[1]))).catch(() => {});
    return { saved: rows.length };
  },

  // ---------------------------------------------------------------------------------------------
  // Sending

  /** Someone is looking at the app: a connection that is alive and not in the background. */
  present(uid) {
    for (const ws of this.sockets.get(uid) || []) if (this.alive(ws) && !ws.deserializeAttachment()?.away) return true;
    return false;
  },

  /**
   * Queues a notification for `uid`. `pref` is the setting it belongs to. Options: always (even
   * while they're in the app), web (web devices only), urgent, ttl (seconds), limit ([key, n, ms]).
   */
  notify(uid, pref, note, opt = {}) {
    const u = this.user(uid);
    if (!u || u.suspended || u.demo || this.pushPrefs(u)[pref] === false) return false;
    if (!opt.always && this.present(uid)) return false;
    if (!this.sql.exec(`SELECT 1 FROM push_sub WHERE uid = ? ${opt.web ? "AND kind = 'web'" : ''} LIMIT 1`, uid).toArray().length) return false;
    if (opt.limit && !this.allow(...opt.limit)) return false;
    this.sql.exec('INSERT INTO push_out (uid, data, at) VALUES (?, ?, ?)', uid, JSON.stringify({ note, opt }), Date.now());
    this.wakeAt(Date.now()).catch(() => {});
    return true;
  },

  /** A new message in a direct conversation. */
  notifyMessage(from, to, text) {
    const preview = this.pushPrefs(to).preview;
    this.notify(to.id, 'messages', { title: from.name, body: preview ? short(text) : 'Sent you a message', url: `/chat/dm_${from.id}`, tag: `dm-${from.id}` }, { urgent: true, limit: [`pn:dm:${to.id}:${from.id}`, 6, 60_000] });
  },

  /** A new message in a group: members who haven't muted it, can see it and aren't blocked either way. */
  notifyGroup(g, from, text) {
    const rows = this.sql
      .exec("SELECT DISTINCT m.uid FROM grp_member m JOIN push_sub p ON p.uid = m.uid WHERE m.gid = ? AND m.role IN ('owner', 'member') AND m.muted = 0 AND m.uid != ? LIMIT 500", g.id, from.id)
      .toArray();
    for (const { uid } of rows) {
      const viewer = this.user(uid);
      if (!viewer || !this.canViewGroup(viewer, g) || this.hiddenFrom(viewer, from.id)) continue;
      const preview = this.pushPrefs(viewer).preview;
      this.notify(uid, 'groups', { title: g.name, body: preview ? short(`${from.name}: ${text}`) : `${from.name} sent a message`, url: `/group/${g.id}`, tag: `g-${g.id}` }, { limit: [`pn:g:${uid}:${g.id}`, 1, 30_000] });
    }
  },

  /** Friend requests, and requests accepted. */
  notifyFriend(from, to, accepted) {
    const note = accepted ? { title: 'Friend request accepted', body: `${from.name} is now your friend` } : { title: 'Friend request', body: `${from.name} wants to be friends` };
    this.notify(to.id, 'friends', { ...note, url: '/friends', tag: `fr-${from.id}` }, { limit: [`pn:fr:${to.id}:${from.id}:${accepted ? 'a' : 'r'}`, 1, 6 * 3_600_000] });
  },

  async wakeAt(t) {
    const cur = await this.ctx.storage.getAlarm();
    if (cur == null || cur > t) await this.ctx.storage.setAlarm(t);
  },

  /** When the next deadline reminder is due, if any. */
  nextReminder() {
    return this.sql.exec('SELECT MIN(at) AS at FROM push_due').one().at ?? null;
  },

  /** Sends what's queued, up to BATCH requests. Returns whether more is waiting. */
  async drainPush() {
    const t = Date.now();
    this.sql.exec('DELETE FROM push_out WHERE at < ?', t - 3_600_000);
    for (const r of this.sql.exec('SELECT * FROM push_due WHERE at <= ? ORDER BY at LIMIT 100', t).toArray()) {
      this.sql.exec('DELETE FROM push_due WHERE uid = ? AND id = ?', r.uid, r.id);
      // The focus timer: only worth sending on time, and not while they're looking at the app
      // (it says so itself). A class: only on time, as it's started soon after. Deadlines: even
      // hours late, and even while they're using the app, as a reminder can come from another device.
      const note = { title: r.title, body: r.body, url: r.url };
      const late = t - r.at;
      if (r.id.startsWith('focus')) {
        if (late < 10 * 60_000) this.notify(r.uid, 'focus', { ...note, tag: 'focus' }, { web: true, urgent: true, ttl: 15 * 60 });
      } else if (r.id.startsWith('c:')) {
        if (late < 10 * 60_000) this.notify(r.uid, 'classes', { ...note, tag: 'class' }, { always: true, web: true, urgent: true, ttl: 20 * 60 });
      } else if (r.id.startsWith('s:') || r.id.startsWith('m:')) {
        // Smart study and money reminders: about this moment, so only on time, and not while
        // they're looking at the app.
        const pref = r.id.startsWith('s:') ? 'study' : 'money';
        if (late < 45 * 60_000) this.notify(r.uid, pref, { ...note, tag: pref }, { web: true, ttl: 90 * 60 });
      } else if (late < 6 * 3_600_000) this.notify(r.uid, 'deadlines', { ...note, tag: `r-${r.id}` }, { always: true, web: true, ttl: 6 * 3600 });
    }
    let budget = BATCH;
    const jobs = [];
    for (const r of this.sql.exec('SELECT * FROM push_out ORDER BY n LIMIT 100').toArray()) {
      const { note, opt } = JSON.parse(r.data);
      const subs = this.sql.exec(`SELECT * FROM push_sub WHERE uid = ? ${opt.web ? "AND kind = 'web'" : ''}`, r.uid).toArray();
      if (subs.length > budget && jobs.length) break;
      this.sql.exec('DELETE FROM push_out WHERE n = ?', r.n);
      for (const s of subs.slice(0, budget)) jobs.push(this.deliver(s, note, opt));
      budget -= subs.length;
      if (budget <= 0) break;
    }
    await Promise.allSettled(jobs);
    return this.sql.exec('SELECT COUNT(*) AS n FROM push_out').one().n > 0;
  },

  /** Sends one notification to one device. True if the push service took it. */
  async deliver(sub, note, opt = {}) {
    const payload = { title: note.title, body: note.body || '', url: note.url || '/', tag: note.tag || '' };
    const ttl = String(Math.max(0, Math.min(opt.ttl ?? 2 * 86400, 28 * 86400)));
    try {
      if (sub.kind === 'expo') {
        const res = await fetch(this.env?.EXPO_PUSH_URL || EXPO_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ to: sub.endpoint.slice(5), title: payload.title, body: payload.body, data: { url: payload.url }, sound: 'default', priority: opt.urgent ? 'high' : 'default', ttl: Number(ttl) }),
        });
        const j = await res.json().catch(() => ({}));
        const d = Array.isArray(j?.data) ? j.data[0] : j?.data;
        return this.pushResult(sub, res.ok && d?.status === 'ok', d?.details?.error === 'DeviceNotRegistered');
      }
      const body = await encryptPush(JSON.stringify(payload), sub.p256dh, sub.auth);
      const res = await fetch(sub.endpoint, {
        method: 'POST',
        headers: {
          Authorization: await this.vapidAuth(sub.endpoint),
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: ttl,
          Urgency: opt.urgent ? 'high' : 'normal',
          ...(topic(payload.tag) ? { Topic: topic(payload.tag) } : {}),
        },
        body,
      });
      return this.pushResult(sub, res.ok, res.status === 404 || res.status === 410);
    } catch {
      return this.pushResult(sub, false, false);
    }
  },

  /** A device that's gone (or failed ten times running) is forgotten. */
  pushResult(sub, ok, gone) {
    if (ok) {
      if (sub.fails) this.sql.exec('UPDATE push_sub SET fails = 0 WHERE endpoint = ?', sub.endpoint);
      return true;
    }
    if (gone || sub.fails >= 9) this.sql.exec('DELETE FROM push_sub WHERE endpoint = ?', sub.endpoint);
    else this.sql.exec('UPDATE push_sub SET fails = fails + 1 WHERE endpoint = ?', sub.endpoint);
    return false;
  },

  /** "Send a test": straight to every device on the account, with the real result. */
  async pushTest(u) {
    const subs = this.sql.exec('SELECT * FROM push_sub WHERE uid = ?', u.id).toArray();
    if (!subs.length) throw new HttpError(409, 'Turn on notifications on this device first.', 'no-devices');
    if (!this.allow(`ptest:${u.id}`, 5, 600_000)) throw new HttpError(429, 'Wait a few minutes before sending another test.');
    const results = await Promise.all(subs.map((s) => this.deliver(s, { title: 'UniCircle', body: 'Notifications are working.', url: '/notifications', tag: 'test' }, { ttl: 600, urgent: true })));
    const sent = results.filter(Boolean).length;
    return { sent, failed: results.length - sent };
  },

  // ---------------------------------------------------------------------------------------------
  // Your data

  pushExport(u) {
    return {
      notifications: {
        settings: this.pushPrefs(u),
        devices: this.sql.exec('SELECT kind, added FROM push_sub WHERE uid = ? ORDER BY added', u.id).toArray().map((r) => ({ type: r.kind === 'expo' ? 'app' : 'web', added: new Date(r.added).toISOString() })),
        upcomingReminders: this.sql.exec('SELECT title, body, at FROM push_due WHERE uid = ? ORDER BY at', u.id).toArray().map((r) => ({ title: r.title, detail: r.body, at: new Date(r.at).toISOString() })),
      },
    };
  },

  pushDelete(uid) {
    this.sql.exec('DELETE FROM push_sub WHERE uid = ?', uid);
    this.sql.exec('DELETE FROM push_due WHERE uid = ?', uid);
    this.sql.exec('DELETE FROM push_out WHERE uid = ?', uid);
  },
};
