// Shared helpers for the server tests. BASE is set by run.mjs.
export const BASE = process.env.BASE || 'http://localhost:8797';
let fails = 0;
export const ok = (c, l) => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`);
  if (!c) fails++;
};
export const done = () => {
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exitCode = fails ? 1 : 0;
};
export const api = async (t, p, m = 'GET', b, headers = {}) => {
  const raw = b instanceof Uint8Array || b instanceof ArrayBuffer;
  const r = await fetch(BASE + p, {
    method: m,
    headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), ...(t ? { Authorization: 'Bearer ' + t } : {}), ...headers },
    body: b === undefined ? undefined : raw ? b : JSON.stringify(b),
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
export const all = [];
export const reg = async (name, uni = 'University of Manchester', course = 'BSc Maths', year = 'Year 1') => {
  const r = (await api(null, '/api/register', 'POST', { name, university: uni, course, year })).json;
  all.push(r);
  r.id = r.me?.id;
  return r;
};
export const verify = async (t, email) => {
  const s = await api(t, '/api/verify/start', 'POST', { email });
  if (s.status !== 200) return s;
  return api(t, '/api/verify/check', 'POST', { code: s.json.devCode });
};
/** A verified student. */
export const student = async (name, email, uni) => {
  const r = await reg(name, uni);
  await verify(r.token, email);
  return r;
};
export const friends = async (a, b) => {
  await api(a.token, '/api/friends/request', 'POST', { id: b.id });
  await api(b.token, '/api/friends/accept', 'POST', { id: a.id });
};
export const ws = (token) =>
  new Promise((res, rej) => {
    const w = new WebSocket(BASE.replace('http', 'ws') + '/ws');
    w.events = [];
    w.onopen = () => w.send(JSON.stringify({ type: 'auth', token }));
    w.onmessage = (e) => {
      const d = JSON.parse(e.data);
      w.events.push(d);
      if (d.type === 'snapshot' && !w.snap) {
        w.snap = d;
        res(w);
      }
    };
    w.onerror = rej;
  });
/** Waits for the next event of a type (and matching `test`) on a socket. */
export const next = (w, type, test = () => true, ms = 3000) =>
  new Promise((res) => {
    const seen = w.events.length;
    const t0 = Date.now();
    const tick = () => {
      const hit = w.events.slice(seen).find((e) => e.type === type && test(e));
      if (hit) return res(hit);
      if (Date.now() - t0 > ms) return res(null);
      setTimeout(tick, 25);
    };
    tick();
  });
export const send = (w, msg) =>
  new Promise((res) => {
    const clientId = 'c' + Math.random();
    const h = (e) => {
      const d = JSON.parse(e.data);
      if (d.clientId === clientId) {
        w.removeEventListener('message', h);
        res(d);
      }
    };
    w.addEventListener('message', h);
    w.send(JSON.stringify({ ...msg, clientId }));
  });
export const cleanup = async () => {
  for (const a of all) if (a.token) await api(a.token, '/api/me', 'DELETE');
};
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
