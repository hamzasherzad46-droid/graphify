const BASE = process.env.BASE || 'http://localhost:8798';
let fails = 0;
const ok = (c, l) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`); if (!c) fails++; };
const api = async (t, p, m = 'GET', b) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b && JSON.stringify(b) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const reg = async (name, uni) => (await api(null, '/api/register', 'POST', { name, university: uni, course: 'x', year: '1st year' })).json;
const O = await reg('Owner Admin', 'University of Manchester');
const S2 = await reg('Mo Manc', 'University of Manchester');
try {
  // Owner email (a gmail) is allowed, gets a real code, verified as Manchester.
  const s = await api(O.token, '/api/verify/start', 'POST', { email: 'owner@gmail.com' });
  ok(s.status === 200 && s.json.university === 'University of Manchester' && /^\d{6}$/.test(s.json.devCode), `owner email accepted as ${s.json.university}`);
  const v = await api(O.token, '/api/verify/check', 'POST', { code: s.json.devCode });
  ok(v.status === 200 && v.json.me.verified && v.json.me.university === 'University of Manchester', 'owner verified at Manchester');
  // A non-owner gmail is still refused.
  ok((await api(S2.token, '/api/verify/start', 'POST', { email: 'random@gmail.com' })).status === 400, 'ordinary gmail still refused');
  // Verify a real Manchester student, then the owner should see them (same circle).
  const s2 = await api(S2.token, '/api/verify/start', 'POST', { email: 'mo@manchester.ac.uk' });
  await api(S2.token, '/api/verify/check', 'POST', { code: s2.json.devCode });
  const seen = (await api(O.token, '/api/people?q=')).json.people.map((p) => p.name);
  ok(seen.includes('Mo Manc'), `owner sees Manchester students: ${seen.join(', ')}`);
  // Owner switches to Leeds in their profile, re-verifies with the owner email -> Leeds.
  await api(O.token, '/api/me', 'PUT', { university: 'University of Leeds' });
  const s3 = await api(O.token, '/api/verify/start', 'POST', { email: 'owner@gmail.com' });
  const v3 = await api(O.token, '/api/verify/check', 'POST', { code: s3.json.devCode });
  ok(v3.json.me.university === 'University of Leeds', `owner can move to Leeds for testing: now ${v3.json.me.university}`);
} finally {
  await api(O.token, '/api/me', 'DELETE'); await api(S2.token, '/api/me', 'DELETE');
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exitCode = fails ? 1 : 0;
}
