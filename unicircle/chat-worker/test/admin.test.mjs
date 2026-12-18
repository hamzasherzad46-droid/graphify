// Admin rules: the owner sees every university; students still only see their own.
const BASE = process.env.BASE || 'http://localhost:8798';
let fails = 0;
const ok = (c, l) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`); if (!c) fails++; };
const api = async (t, p, m = 'GET', b) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b && JSON.stringify(b) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const reg = async (name, uni) => (await api(null, '/api/register', 'POST', { name, university: uni, course: 'BSc Maths', year: '1st year' })).json;
const verify = async (t, email) => { const s = await api(t, '/api/verify/start', 'POST', { email }); return api(t, '/api/verify/check', 'POST', { code: s.json.devCode }); };
const names = async (t, q = '') => (await api(t, '/api/people?q=' + encodeURIComponent(q))).json.people?.map((p) => p.name) || [];
const ws = (token) => new Promise((res) => { const w = new WebSocket(BASE.replace('http', 'ws') + '/ws'); w.onopen = () => w.send(JSON.stringify({ type: 'auth', token })); w.onmessage = (e) => { const d = JSON.parse(e.data); if (d.type === 'snapshot') res(w); }; });
const sendOn = (w, to, text) => new Promise((res) => { const clientId = 'c' + Math.random(); const h = (e) => { const d = JSON.parse(e.data); if (d.clientId === clientId) { w.removeEventListener('message', h); res(d); } }; w.addEventListener('message', h); w.send(JSON.stringify({ type: 'send', to, text, clientId })); });

const O = await reg('Owner Admin', 'University of Manchester');
const M = await reg('Mo Manc', 'University of Manchester');
const L = await reg('Lena Leeds', 'University of Leeds');
const E = await reg('Ed Edinburgh', 'University of Edinburgh');
const all = [O, M, L, E];
try {
  await verify(M.token, 'mo@manchester.ac.uk');
  await verify(L.token, 'lena@leeds.ac.uk');
  await verify(E.token, 'ed@ed.ac.uk');
  // Lena and Ed put up flatmate listings.
  await api(L.token, '/api/flatmate', 'PUT', { profile: { visible: true, bio: 'Leeds room', area: 'Hyde Park' } });
  await api(E.token, '/api/flatmate', 'PUT', { profile: { visible: true, bio: 'Edinburgh room' } });

  // Before the owner code: not admin, locked.
  ok((await api(O.token, '/api/me')).json.me.admin === false, 'not admin before the code');
  const v = await verify(O.token, 'owner@gmail.com');
  ok(v.status === 200 && v.json.me.verified && v.json.me.admin === true, 'owner email code -> admin');
  ok(v.json.flatmates.listings.length === 2, `admin sees flatmate listings at every university: ${v.json.flatmates.listings.length}`);

  const seen = await names(O.token);
  ok(['Mo Manc', 'Lena Leeds', 'Ed Edinburgh'].every((n) => seen.includes(n)), `admin finds every university: ${seen.join(', ')}`);
  const leeds = await names(O.token, 'leeds');
  ok(leeds.includes('Lena Leeds') && !leeds.includes('Mo Manc'), `admin search by university "leeds": ${leeds.join(', ')}`);

  // Students still only see their own university.
  ok((await names(L.token)).join() === '', `Leeds student sees nobody from elsewhere (not even admin): [${(await names(L.token)).join(', ')}]`);
  ok((await names(M.token)).includes('Owner Admin') && !(await names(M.token)).includes('Lena Leeds'), 'Manchester student sees admin, not Leeds');
  ok((await names(L.token, 'manchester')).length === 0, 'Leeds student searching "manchester" finds nobody');
  ok((await api(L.token, '/api/me')).json.flatmates.listings.length === 0, 'Leeds student sees no other university listings');
  ok((await api(L.token, '/api/me')).json.me.admin === false, 'student is not admin');

  // Admin adds Lena, she accepts; they can message both ways.
  const lid = (await api(L.token, '/api/me')).json.me.id;
  const oid = v.json.me.id;
  ok((await api(O.token, '/api/friends/request', 'POST', { id: lid })).status === 200, 'admin can add a Leeds student');
  ok((await api(L.token, '/api/friends/accept', 'POST', { id: oid })).status === 200, 'Leeds student can accept the admin');
  const wo = await ws(O.token), wl = await ws(L.token);
  ok((await sendOn(wo, lid, 'Hi from admin')).type === 'ack', 'admin can message a Leeds student');
  ok((await sendOn(wl, oid, 'Hi admin')).type === 'ack', 'Leeds student can reply to the admin');
  // Admin can message Ed (flatmate listing) without being friends; Ed can reply.
  const eid = (await api(E.token, '/api/me')).json.me.id;
  ok((await sendOn(wo, eid, 'Is the room free?')).type === 'ack', 'admin can message an Edinburgh flatmate listing');
  // Students across universities still can't.
  ok((await api(L.token, '/api/friends/request', 'POST', { id: eid })).status === 403, 'Leeds -> Edinburgh friend request still refused');
  ok((await sendOn(wl, eid, 'hey')).reason === 'other-uni', 'Leeds -> Edinburgh message still refused');
  wo.close(); wl.close();

  // A gmail that isn't the owner's gets nothing.
  ok((await api(E.token, '/api/verify/start', 'POST', { email: 'someone@gmail.com' })).status === 400, 'ordinary gmail refused');

  // Admin switches university in the profile: stays admin, no new code needed.
  const u = await api(O.token, '/api/me', 'PUT', { university: 'University of Leeds' });
  const after = (await api(O.token, '/api/me')).json.me;
  ok(u.json.me.admin && after.verified && after.admin && after.university === 'University of Leeds', 'admin moving university stays admin');
  ok((await names(L.token)).includes('Owner Admin'), 'Leeds students now see the admin');

  // A student changing university still loses verification.
  await api(M.token, '/api/me', 'PUT', { university: 'University of Leeds' });
  ok((await api(M.token, '/api/me')).json.me.verified === false, 'student moving university still unverified');

  // The owner on a new phone: confirming the owner email signs in to the same admin account.
  const O2 = await reg('Owner New Phone', 'University of Manchester');
  all.push(O2);
  const v2 = await verify(O2.token, 'owner@gmail.com');
  ok(v2.json.signedIn?.id === O.me.id && v2.json.me.admin && v2.json.me.name === 'Owner Admin', 'owner on a new phone signs in to the same admin account');
  ok((await api(v2.json.signedIn.token, '/api/me')).json.me?.admin && (await api(O.token, '/api/me')).json.me?.admin, 'both phones are admin');
} finally {
  for (const a of all) await api(a.token, '/api/me', 'DELETE');
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exitCode = fails ? 1 : 0;
}
