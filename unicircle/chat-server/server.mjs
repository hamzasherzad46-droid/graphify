/**
 * UniCircle chat server: accounts, friends, real-time messages and flatmate listings.
 *
 *   REDIS_URL=redis://... node server.mjs      (listens on PORT, default 8790)
 *
 * Everything lives in memory while the server runs, so reads and message delivery never wait on a
 * database. Every change is also written to Redis, which is loaded back on start. Without REDIS_URL
 * the server runs in memory only (for local development).
 *
 * HTTP (JSON, `Authorization: Bearer <token>` except register):
 *   POST   /api/register         { name, university, course, year } -> { token, me }
 *   GET    /api/me                -> snapshot
 *   PUT    /api/me                { name?, university?, course?, year? }
 *   DELETE /api/me                deletes the account, its friendships and its messages
 *   GET    /api/people?q=         search, or suggestions when q is empty
 *   POST   /api/friends/:action   { id }   action: request | accept | decline | cancel | remove
 *   PUT    /api/flatmate          { profile }   (null to take your listing down)
 *
 * WebSocket /ws. Client sends { type: 'auth', token } first, then:
 *   { type: 'send', to, text, clientId }  -> { type: 'ack', clientId, message } (or 'error')
 *   { type: 'read', with }                 marks a conversation read
 *   { type: 'ping' }                       -> { type: 'pong' }
 * Server pushes: snapshot, message, social, flatmates, presence.
 */
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { createClient } from 'redis';

const PORT = Number(process.env.PORT || 8790);
const COLORS = ['#3D5BFF', '#7B6CF6', '#1FA38A', '#E07A5F', '#D4A72C', '#C2569B', '#2B8FD6', '#5E6A8F'];
const KEEP = 1000; // messages kept per conversation
const SEND_IN_SNAPSHOT = 200; // most recent messages sent per conversation on connect

// ---------------------------------------------------------------------------------------------
// State

/** @type {Map<string, any>} */
const users = new Map();
/** @type {Map<string, string>} token hash -> user id */
const byToken = new Map();
/** @type {Map<string, any[]>} conversation id -> messages, oldest first */
const convs = new Map();
/** @type {Map<string, Set<any>>} user id -> open sockets */
const sockets = new Map();

const hash = (t) => createHash('sha256').update(t).digest('hex');
const newId = (p) => `${p}_${randomBytes(9).toString('base64url')}`;
const convId = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const now = () => new Date().toISOString();

/** Trim, drop control characters, cap the length. */
function clean(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max);
}

// ---------------------------------------------------------------------------------------------
// Persistence

let redis = null;
const toStored = (u) => ({ ...u, friends: [...u.friends], incoming: [...u.incoming], outgoing: [...u.outgoing] });
const fromStored = (u) => ({ ...u, friends: new Set(u.friends), incoming: new Set(u.incoming), outgoing: new Set(u.outgoing), lastRead: u.lastRead || {} });

function saveUser(u) {
  redis?.set(`u:${u.id}`, JSON.stringify(toStored(u))).catch((e) => console.error('[redis] save user', e.message));
}
function saveMessage(cid, m) {
  redis
    ?.multi()
    .rPush(`m:${cid}`, JSON.stringify(m))
    .lTrim(`m:${cid}`, -KEEP, -1)
    .exec()
    .catch((e) => console.error('[redis] save message', e.message));
}

async function load() {
  if (!process.env.REDIS_URL) {
    console.log('No REDIS_URL: running in memory only.');
    return;
  }
  redis = createClient({ url: process.env.REDIS_URL, socket: { reconnectStrategy: (n) => Math.min(n * 200, 3000) } });
  redis.on('error', (e) => console.error('[redis]', e.message));
  await redis.connect();
  for await (const keys of redis.scanIterator({ MATCH: 'u:*', COUNT: 500 })) {
    for (const key of [].concat(keys)) {
      const raw = await redis.get(key);
      if (!raw) continue;
      const u = fromStored(JSON.parse(raw));
      users.set(u.id, u);
      byToken.set(u.tokenHash, u.id);
    }
  }
  for await (const keys of redis.scanIterator({ MATCH: 'm:*', COUNT: 500 })) {
    for (const key of [].concat(keys)) convs.set(key.slice(2), (await redis.lRange(key, 0, -1)).map((x) => JSON.parse(x)));
  }
  console.log(`Loaded ${users.size} accounts and ${convs.size} conversations.`);
}

// ---------------------------------------------------------------------------------------------
// Views

/** What someone else sees about a user. Friend lists are never exposed, only friends you share. */
function pub(u, viewer) {
  return {
    id: u.id,
    name: u.name,
    university: u.university,
    course: u.course,
    year: u.year,
    color: u.color,
    friendIds: viewer ? [...u.friends].filter((f) => viewer.friends.has(f)) : [],
    online: (sockets.get(u.id)?.size || 0) > 0,
  };
}

function listingOf(u) {
  const f = u.flatmate;
  if (!f || !f.visible) return null;
  return { ...f, id: `fm_${u.id}`, personId: u.id, verified: false, postedAt: f.updatedAt || u.createdAt };
}

function flatmatesFor(viewer) {
  const list = [];
  const people = [];
  for (const u of users.values()) {
    if (u.id === viewer.id) continue;
    const l = listingOf(u);
    if (l) {
      list.push(l);
      people.push(pub(u, viewer));
    }
  }
  list.sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  return { listings: list, people };
}

/** Everyone the user has a connection with, for the people cache on their phone. */
function socialFor(u) {
  const ids = new Set([...u.friends, ...u.incoming, ...u.outgoing]);
  for (const cid of convs.keys()) {
    const [a, b] = cid.split(':');
    if (a === u.id) ids.add(b);
    if (b === u.id) ids.add(a);
  }
  return {
    people: [...ids].map((id) => users.get(id)).filter(Boolean).map((x) => pub(x, u)),
    friends: [...u.friends],
    incoming: [...u.incoming],
    outgoing: [...u.outgoing],
  };
}

function threadsFor(u) {
  const out = [];
  for (const [cid, msgs] of convs) {
    const [a, b] = cid.split(':');
    if (a !== u.id && b !== u.id) continue;
    const other = a === u.id ? b : a;
    if (!users.has(other)) continue;
    const read = u.lastRead[cid] || '';
    out.push({
      with: other,
      messages: msgs.slice(-SEND_IN_SNAPSHOT),
      unread: msgs.filter((m) => m.from === other && m.at > read).length,
    });
  }
  return out;
}

function me(u) {
  return { id: u.id, name: u.name, university: u.university, course: u.course, year: u.year, color: u.color };
}

function snapshot(u) {
  return { type: 'snapshot', me: me(u), ...socialFor(u), threads: threadsFor(u), flatmates: flatmatesFor(u) };
}

// ---------------------------------------------------------------------------------------------
// Push

function push(userId, event) {
  const set = sockets.get(userId);
  if (!set) return;
  const data = JSON.stringify(event);
  for (const ws of set) if (ws.readyState === 1) ws.send(data);
}
const pushSocial = (...ids) => ids.forEach((id) => users.has(id) && push(id, { type: 'social', ...socialFor(users.get(id)) }));
function pushFlatmates() {
  for (const id of sockets.keys()) push(id, { type: 'flatmates', ...flatmatesFor(users.get(id)) });
}
/** Tell someone's friends when they come online or go offline. */
function pushPresence(u, online) {
  for (const f of u.friends) push(f, { type: 'presence', id: u.id, online });
}

// ---------------------------------------------------------------------------------------------
// Limits

const buckets = new Map();
/** Allow `n` actions per `ms` for this key. */
function allow(key, n, ms) {
  const t = Date.now();
  const list = (buckets.get(key) || []).filter((x) => t - x < ms);
  if (list.length >= n) {
    buckets.set(key, list);
    return false;
  }
  list.push(t);
  buckets.set(key, list);
  return true;
}
setInterval(() => {
  const t = Date.now();
  for (const [k, v] of buckets) if (!v.some((x) => t - x < 3_600_000)) buckets.delete(k);
}, 600_000).unref();

// ---------------------------------------------------------------------------------------------
// Actions

function register(body) {
  const name = clean(body.name, 60);
  if (!name) throw new HttpError(400, 'Name is required');
  const token = randomBytes(32).toString('base64url');
  const u = {
    id: newId('u'),
    name,
    university: clean(body.university, 100),
    course: clean(body.course, 100),
    year: clean(body.year, 40),
    color: COLORS[users.size % COLORS.length],
    tokenHash: hash(token),
    createdAt: now(),
    friends: new Set(),
    incoming: new Set(),
    outgoing: new Set(),
    lastRead: {},
    flatmate: null,
  };
  users.set(u.id, u);
  byToken.set(u.tokenHash, u.id);
  saveUser(u);
  return { token, me: me(u) };
}

function updateMe(u, body) {
  for (const [k, max] of [['name', 60], ['university', 100], ['course', 100], ['year', 40]]) {
    if (typeof body[k] === 'string') {
      const v = clean(body[k], max);
      if (k !== 'name' || v) u[k] = v;
    }
  }
  saveUser(u);
  pushSocial(...u.friends, ...u.incoming, ...u.outgoing);
  if (u.flatmate?.visible) pushFlatmates();
  return { me: me(u) };
}

function deleteMe(u) {
  const touched = new Set([...u.friends, ...u.incoming, ...u.outgoing]);
  for (const id of touched) {
    const o = users.get(id);
    if (!o) continue;
    o.friends.delete(u.id);
    o.incoming.delete(u.id);
    o.outgoing.delete(u.id);
    saveUser(o);
  }
  for (const cid of [...convs.keys()]) {
    const [a, b] = cid.split(':');
    if (a === u.id || b === u.id) {
      convs.delete(cid);
      touched.add(a === u.id ? b : a);
      redis?.del(`m:${cid}`).catch(() => {});
    }
  }
  users.delete(u.id);
  byToken.delete(u.tokenHash);
  redis?.del(`u:${u.id}`).catch(() => {});
  for (const ws of sockets.get(u.id) || []) ws.close(4001, 'deleted');
  sockets.delete(u.id);
  pushSocial(...touched);
  if (u.flatmate?.visible) pushFlatmates();
  return { ok: true };
}

function friends(u, action, id) {
  const o = users.get(id);
  if (!o || o.id === u.id) throw new HttpError(404, 'No such student');
  if (!allow(`fr:${u.id}`, 60, 3_600_000)) throw new HttpError(429, 'Too many requests. Try again later.');
  if (action === 'request') {
    if (u.friends.has(id)) return { ok: true };
    if (u.incoming.has(id)) return friends(u, 'accept', id); // they already asked you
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
  saveUser(u);
  saveUser(o);
  pushSocial(u.id, o.id);
  return { ok: true };
}

function people(u, q) {
  const query = clean(q || '', 60).toLowerCase();
  const uni = (u.university || '').toLowerCase();
  const course = (u.course || '').toLowerCase();
  const mutual = (o) => [...o.friends].filter((f) => u.friends.has(f)).length;
  const list = [...users.values()]
    .filter((o) => o.id !== u.id)
    .filter((o) => !query || `${o.name} ${o.course} ${o.university}`.toLowerCase().includes(query))
    .map((o) => ({ o, score: mutual(o) * 4 + (uni && o.university.toLowerCase() === uni ? 2 : 0) + (course && o.course.toLowerCase() === course ? 1 : 0) }))
    .sort((a, b) => b.score - a.score || b.o.createdAt.localeCompare(a.o.createdAt))
    .slice(0, 40);
  return { people: list.map(({ o }) => pub(o, u)) };
}

function setFlatmate(u, body) {
  const p = body.profile;
  if (p !== null && (typeof p !== 'object' || JSON.stringify(p).length > 8000)) throw new HttpError(400, 'Invalid profile');
  u.flatmate = p ? { ...p, bio: clean(p.bio, 1200), updatedAt: now() } : null;
  saveUser(u);
  pushFlatmates();
  return { ok: true };
}

/**
 * Friends can always message each other. So can anyone and a student with a flatmate listing up
 * (they asked to be contacted), and you can always reply to someone who messaged you first.
 */
function canMessage(u, to) {
  if (u.friends.has(to.id) || to.flatmate?.visible) return true;
  return (convs.get(convId(u.id, to.id)) || []).some((m) => m.from === to.id);
}

function send(u, msg) {
  const to = users.get(msg.to);
  const clientId = clean(msg.clientId, 64);
  if (!to) return { type: 'error', clientId, reason: 'no-such-user' };
  if (!canMessage(u, to)) return { type: 'error', clientId, reason: 'not-friends' };
  const text = clean(msg.text, 2000);
  if (!text) return { type: 'error', clientId, reason: 'empty' };
  if (!allow(`msg:${u.id}`, 30, 10_000)) return { type: 'error', clientId, reason: 'slow-down' };
  const cid = convId(u.id, to.id);
  const list = convs.get(cid) || [];
  // A resend after a dropped connection: answer with the message already stored.
  const dup = clientId && list.slice(-50).find((m) => m.from === u.id && m.clientId === clientId);
  if (dup) return { type: 'ack', clientId, message: dup };
  const m = { id: newId('m'), from: u.id, to: to.id, text, at: now(), clientId };
  list.push(m);
  if (list.length > KEEP) list.splice(0, list.length - KEEP);
  convs.set(cid, list);
  u.lastRead[cid] = m.at; // you've read your own message
  push(to.id, { type: 'message', message: m, from: pub(u, to) });
  push(u.id, { type: 'message', message: m, from: pub(to, u) }); // your other devices
  saveMessage(cid, m);
  saveUser(u);
  return { type: 'ack', clientId, message: m };
}

function markRead(u, other) {
  const cid = convId(u.id, other);
  const last = convs.get(cid)?.at(-1);
  if (!last) return;
  u.lastRead[cid] = last.at;
  saveUser(u);
}

// ---------------------------------------------------------------------------------------------
// HTTP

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

function reply(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 64_000) {
        reject(new HttpError(413, 'Too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function authed(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const id = m && byToken.get(hash(m[1]));
  const u = id && users.get(id);
  if (!u) throw new HttpError(401, 'Not signed in');
  return u;
}

const ip = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  const path = url.pathname;
  try {
    if (req.method === 'OPTIONS') return reply(res, 204, {});
    if (path === '/health' || path === '/') return reply(res, 200, { ok: true });
    if (path === '/api/register' && req.method === 'POST') {
      if (!allow(`reg:${ip(req)}`, 20, 3_600_000)) throw new HttpError(429, 'Too many new accounts from here. Try again later.');
      return reply(res, 200, register(await readBody(req)));
    }
    const u = authed(req);
    if (path === '/api/me' && req.method === 'GET') return reply(res, 200, snapshot(u));
    if (path === '/api/me' && req.method === 'PUT') return reply(res, 200, updateMe(u, await readBody(req)));
    if (path === '/api/me' && req.method === 'DELETE') return reply(res, 200, deleteMe(u));
    if (path === '/api/people' && req.method === 'GET') return reply(res, 200, people(u, url.searchParams.get('q')));
    const fr = /^\/api\/friends\/(request|accept|decline|cancel|remove)$/.exec(path);
    if (fr && req.method === 'POST') return reply(res, 200, friends(u, fr[1], String((await readBody(req)).id || '')));
    if (path === '/api/flatmate' && req.method === 'PUT') return reply(res, 200, setFlatmate(u, await readBody(req)));
    throw new HttpError(404, 'Not found');
  } catch (e) {
    if (e instanceof HttpError) return reply(res, e.status, { error: e.message });
    console.error(e);
    return reply(res, 500, { error: 'Something went wrong' });
  }
});

// ---------------------------------------------------------------------------------------------
// WebSocket

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16_000 });

wss.on('connection', (ws) => {
  let user = null;
  ws.alive = true;
  ws.on('pong', () => (ws.alive = true));
  // Sign in within 10 seconds or the connection is closed.
  const authTimer = setTimeout(() => !user && ws.close(4000, 'auth'), 10_000);

  ws.on('message', (raw) => {
    ws.alive = true;
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (msg.type === 'ping') return ws.send('{"type":"pong"}');
    if (!user) {
      if (msg.type !== 'auth') return;
      const id = byToken.get(hash(String(msg.token || '')));
      user = id && users.get(id);
      clearTimeout(authTimer);
      if (!user) return ws.close(4001, 'unknown');
      const set = sockets.get(user.id) || new Set();
      const first = set.size === 0;
      set.add(ws);
      sockets.set(user.id, set);
      ws.send(JSON.stringify(snapshot(user)));
      if (first) pushPresence(user, true);
      return;
    }
    if (!users.has(user.id)) return;
    if (msg.type === 'send') ws.send(JSON.stringify(send(user, msg)));
    else if (msg.type === 'read') markRead(user, String(msg.with || ''));
  });

  ws.on('close', () => {
    clearTimeout(authTimer);
    if (!user) return;
    const set = sockets.get(user.id);
    set?.delete(ws);
    if (set && !set.size) {
      sockets.delete(user.id);
      if (users.has(user.id)) pushPresence(user, false);
    }
  });
});

// Drop connections that stopped answering (phone locked, network gone).
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) {
      ws.terminate();
      continue;
    }
    ws.alive = false;
    ws.ping();
  }
}, 30_000).unref();

await load();
server.listen(PORT, () => console.log(`UniCircle chat server on :${PORT}`));
