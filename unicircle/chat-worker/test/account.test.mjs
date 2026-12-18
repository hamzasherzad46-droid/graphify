// Accounts: signing in on a new phone, downloading your data, and crash reports.
const BASE = process.env.BASE || 'http://localhost:8797';
let fails = 0;
const ok = (c, l) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`); if (!c) fails++; };
const api = async (t, p, m = 'GET', b) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b && JSON.stringify(b) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const reg = async (name, uni = 'University of Manchester') => (await api(null, '/api/register', 'POST', { name, university: uni, course: 'BSc Maths', year: 'Year 1' })).json;
const verify = async (t, email) => { const s = await api(t, '/api/verify/start', 'POST', { email }); return api(t, '/api/verify/check', 'POST', { code: s.json.devCode }); };
const ws = (token) => new Promise((res) => { const w = new WebSocket(BASE.replace('http', 'ws') + '/ws'); w.onopen = () => w.send(JSON.stringify({ type: 'auth', token })); w.onmessage = (e) => { const d = JSON.parse(e.data); if (d.type === 'snapshot') res(w); }; });
const sendOn = (w, to, text) => new Promise((res) => { const clientId = 'c' + Math.random(); const h = (e) => { const d = JSON.parse(e.data); if (d.clientId === clientId) { w.removeEventListener('message', h); res(d); } }; w.addEventListener('message', h); w.send(JSON.stringify({ type: 'send', to, text, clientId })); });

const all = [];
try {
  // Amy uses UniCircle on her first phone: verified, a friend, a conversation.
  const A = await reg('Amy Phone'); all.push(A);
  const B = await reg('Ben Friend'); all.push(B);
  await verify(A.token, 'amy@manchester.ac.uk');
  await verify(B.token, 'ben@manchester.ac.uk');
  await api(B.token, '/api/friends/request', 'POST', { id: A.me.id });
  await api(A.token, '/api/friends/accept', 'POST', { id: B.me.id });
  const wb = await ws(B.token);
  ok((await sendOn(wb, A.me.id, 'See you at the library')).type === 'ack', 'Ben messages Amy');
  wb.close();

  // A new phone: sign-up makes a fresh account, then the same email signs in to the old one.
  const A2 = await reg('Amy New Phone'); all.push(A2);
  const v = await verify(A2.token, 'amy@manchester.ac.uk');
  ok(v.status === 200 && v.json.signedIn?.id === A.me.id && typeof v.json.signedIn?.token === 'string', 'same email on a new phone signs in to the existing account');
  ok(v.json.me?.name === 'Amy Phone' && v.json.me?.verified, 'the snapshot is the existing account, verified');
  ok(v.json.friends?.includes(B.me.id), 'friends come back');
  ok(v.json.threads?.some((t) => t.with === B.me.id && t.messages.some((m) => m.text === 'See you at the library')), 'messages come back');
  ok((await api(A2.token, '/api/me')).status === 401, 'the empty sign-up account is gone');
  const T2 = v.json.signedIn.token;
  ok((await api(T2, '/api/me')).json.me?.id === A.me.id, 'the new phone’s key works');
  ok((await api(A.token, '/api/me')).status === 200, 'the first phone stays signed in');
  const w2 = await ws(T2);
  ok((await sendOn(w2, B.me.id, 'On my way')).type === 'ack', 'the new phone can message');
  w2.close();

  // Download my data.
  const ex = await api(T2, '/api/me/export');
  ok(ex.status === 200 && ex.json.account?.id === A.me.id && ex.json.account?.name === 'Amy Phone', 'export has the account');
  ok(ex.json.friends?.some((f) => f.name === 'Ben Friend'), 'export lists friends by name');
  const conv = ex.json.conversations?.find((c) => c.with.name === 'Ben Friend');
  ok(conv && conv.messages.some((m) => m.from === 'them' && m.text === 'See you at the library') && conv.messages.some((m) => m.from === 'you' && m.text === 'On my way'), 'export has the conversation both ways');
  ok(!JSON.stringify(ex.json).includes('amy@manchester.ac.uk') && ex.json.signedInPhones === 2, 'no email address in the export; two phones signed in');
  ok((await api(null, '/api/me/export')).status === 401, 'export needs sign-in');

  // Someone who already has friends keeps their own account: the email moves instead.
  const C = await reg('Carl Busy'); all.push(C);
  await verify(C.token, 'carl@manchester.ac.uk');
  await api(C.token, '/api/friends/request', 'POST', { id: B.me.id });
  const vc = await verify(C.token, 'amy@manchester.ac.uk');
  ok(vc.status === 200 && !vc.json.signedIn && vc.json.me.id === C.me.id, 'a lived-in account isn’t swapped for another');
  ok((await api(A.token, '/api/me')).json.me?.verified === false, 'the email moved, so the old account is no longer verified');

  // Crash reports.
  ok((await api(null, '/api/client-error', 'POST', { message: 'Boom in test', where: 'test', platform: 'web' })).status === 200, 'an app error can be reported without signing in');
  ok((await api(null, '/api/client-error', 'POST', {})).status === 400, 'an empty report is refused');
  ok((await api(B.token, '/api/admin/errors')).status === 403, 'only the admin can read errors');
  const O = await reg('Owner Admin'); all.push(O);
  await verify(O.token, 'owner@gmail.com');
  const errs = await api(O.token, '/api/admin/errors');
  ok(errs.status === 200 && errs.json.errors.some((e) => e.message === 'Boom in test' && e.where === 'test'), 'the admin reads errors');

  // Deleting the account signs out every phone.
  ok((await api(T2, '/api/me', 'DELETE')).status === 200, 'delete from the new phone');
  ok((await api(T2, '/api/me')).status === 401 && (await api(A.token, '/api/me')).status === 401, 'both phones are signed out');
} finally {
  for (const a of all) if (a.token) await api(a.token, '/api/me', 'DELETE');
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exitCode = fails ? 1 : 0;
}
