// Apple safety rules: word filter, block, report, auto-suspend, admin, contact, App Review sandbox.
const BASE = process.env.BASE || 'http://localhost:8798';
let fails = 0;
const ok = (c, l) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}`); if (!c) fails++; };
const api = async (t, p, m = 'GET', b) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b && JSON.stringify(b) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const reg = async (name, uni = 'University of Manchester', course = 'BSc Maths') => (await api(null, '/api/register', 'POST', { name, university: uni, course, year: 'Year 1' }));
const verify = async (t, email) => { const s = await api(t, '/api/verify/start', 'POST', { email }); return api(t, '/api/verify/check', 'POST', { code: s.json.devCode }); };
const names = async (t, q = '') => (await api(t, '/api/people?q=' + encodeURIComponent(q))).json.people?.map((p) => p.name) || [];
const meOf = async (t) => (await api(t, '/api/me')).json;
const ws = (token) => new Promise((res) => { const w = new WebSocket(BASE.replace('http', 'ws') + '/ws'); w.onopen = () => w.send(JSON.stringify({ type: 'auth', token })); w.onmessage = (e) => { const d = JSON.parse(e.data); if (d.type === 'snapshot') res(w); }; });
const sendOn = (w, to, text) => new Promise((res) => { const clientId = 'c' + Math.random(); const h = (e) => { const d = JSON.parse(e.data); if (d.clientId === clientId) { w.removeEventListener('message', h); res(d); } }; w.addEventListener('message', h); w.send(JSON.stringify({ type: 'send', to, text, clientId })); });
const all = [];
const acct = async (name, email, uni) => { const r = (await reg(name, uni)).json; all.push(r); if (email) await verify(r.token, email); r.id = r.me.id; return r; };

try {
  // --- Word filter
  ok((await reg('Big ' + 'sh1t' + ' Dave')).status === 400, 'swearing in a name refused at sign-up');
  ok((await reg('Dave', 'University of Manchester', 'BSc ' + 'p0rn' + ' studies')).status === 400, 'sexual word in a course refused');
  const A = await acct('Alice Ok', 'alice@manchester.ac.uk');
  ok((await api(A.token, '/api/me', 'PUT', { name: 'Alice ' + 'fuck' + 'face' })).status === 400, 'swearing refused when renaming');
  ok((await meOf(A.token)).me.name === 'Alice Ok', 'name unchanged after refusal');
  ok((await api(A.token, '/api/me', 'PUT', { name: 'Alice Penistone' })).status === 200, 'real place name allowed');
  ok((await api(A.token, '/api/flatmate', 'PUT', { profile: { visible: true, bio: 'a ' + 'sh1t' + 'hole', areas: ['Fallowfield'] } })).status === 400, 'swearing in a flatmate listing refused');
  ok((await api(A.token, '/api/flatmate', 'PUT', { profile: { visible: true, bio: 'Lovely room', areas: ['Fallowfield'] } })).status === 200, 'clean listing allowed');

  const B = await acct('Ben Ok', 'ben@manchester.ac.uk');
  await api(B.token, '/api/friends/request', 'POST', { id: A.id });
  await api(A.token, '/api/friends/accept', 'POST', { id: B.id });
  const wa = await ws(A.token), wb = await ws(B.token);
  const slur = ['re', 'tard'].join('');
  const m1 = await sendOn(wb, A.id, 'you ' + slur);
  ok(m1.type === 'ack' && !m1.message.text.includes(slur) && m1.message.text.includes('***'), 'slur starred out of a message: ' + m1.message?.text);
  const m2 = await sendOn(wb, A.id, 'this is ' + 'fucking' + ' great');
  ok(m2.message.text.includes('fucking'), 'swearing kept in private messages');

  // --- Block
  ok((await api(A.token, '/api/block', 'POST', { id: B.id })).status === 200, 'Alice blocks Ben');
  let snapA = await meOf(A.token);
  ok(!snapA.friends.includes(B.id) && snapA.blocked.includes(B.id), 'friendship ended, Ben in Alice’s blocked list');
  ok(!(await names(A.token)).includes('Ben Ok') && !(await names(B.token)).includes('Alice Ok'), 'hidden from each other in search');
  ok((await meOf(B.token)).flatmates.listings.length === 0, 'Alice’s listing hidden from Ben');
  ok((await meOf(B.token)).blocked.length === 0, 'Ben isn’t told he was blocked');
  ok((await sendOn(wb, A.id, 'hi?')).reason === 'blocked', 'Ben can’t message Alice');
  ok((await sendOn(wa, B.id, 'hi?')).reason === 'blocked', 'Alice can’t message Ben');
  ok((await api(B.token, '/api/friends/request', 'POST', { id: A.id })).status === 403, 'Ben can’t send a friend request');
  await api(A.token, '/api/block', 'POST', { id: B.id, blocked: false });
  ok((await names(A.token)).includes('Ben Ok'), 'unblock: visible again');
  wa.close(); wb.close();

  // --- Reports and auto-suspend
  const V = await acct('Victor Troll', 'victor@manchester.ac.uk');
  const R1 = await acct('Reporter One', 'r1@manchester.ac.uk');
  const R2 = await acct('Reporter Two', 'r2@manchester.ac.uk');
  const L = await acct('Leeds Stranger', 'ls@leeds.ac.uk', 'University of Leeds');
  ok((await api(L.token, '/api/report', 'POST', { id: V.id, reason: 'spam' })).status === 404, 'a student at another university can’t report them');
  const U = (await reg('Throwaway')).json; all.push(U);
  ok((await api(U.token, '/api/report', 'POST', { id: V.id, reason: 'spam' })).status === 404, 'an unverified made-up account can’t report them');
  ok((await api(R1.token, '/api/report', 'POST', { id: V.id, reason: 'harassment', note: 'rude', block: true })).status === 200, 'report accepted');
  ok((await meOf(R1.token)).blocked.includes(V.id), 'report can block at the same time');
  await api(R2.token, '/api/report', 'POST', { id: V.id, reason: 'hate' });
  await api(R2.token, '/api/report', 'POST', { id: V.id, reason: 'hate' }); // same person twice counts once
  ok(!(await meOf(V.token)).me.suspended, 'two reporters: not suspended yet');
  // A second, lived-in account (it has a friend request out) takes Reporter Two's email. An empty
  // one would simply sign in to Reporter Two's account instead.
  const R2b = await acct('Reporter Two Again', 'r2b@manchester.ac.uk');
  await api(R2b.token, '/api/friends/request', 'POST', { id: R1.id });
  await verify(R2b.token, 'r2@manchester.ac.uk');
  ok((await api(R2b.token, '/api/report', 'POST', { id: V.id, reason: 'hate' })).status === 200 && !(await meOf(V.token)).me.suspended, 'same email on a second account still counts once');
  await api(A.token, '/api/report', 'POST', { id: V.id, reason: 'spam' });
  ok((await meOf(V.token)).me.suspended === true, 'three different reporters: suspended automatically');
  ok(!(await names(B.token)).includes('Victor Troll'), 'suspended student hidden from others');
  ok((await api(V.token, '/api/people?q=')).json.locked === true, 'suspended student can’t search');
  const wv = await ws(V.token);
  ok((await sendOn(wv, B.id, 'hello')).reason === 'suspended', 'suspended student can’t message');
  wv.close();
  const V2 = (await reg('Victor Again')).json; all.push(V2);
  ok((await api(V2.token, '/api/verify/start', 'POST', { email: 'victor@manchester.ac.uk' })).status === 403, 'their university email can’t be used on a new account');

  // --- Admin
  ok((await api(A.token, '/api/admin/reports')).status === 403, 'non-admin can’t read reports');
  ok((await api(A.token, '/api/admin/suspend', 'POST', { id: V.id, suspended: false })).status === 403, 'non-admin can’t suspend');
  const O = await acct('Owner Admin', 'owner@gmail.com');
  const reps = (await api(O.token, '/api/admin/reports')).json.reports;
  ok(reps.length === 5 && reps.every((r) => r.about?.name === 'Victor Troll') && reps.some((r) => r.note === 'rude'), `admin reads reports: ${reps.length}`);
  ok((await api(O.token, '/api/people?q=victor')).json.people.find((p) => p.name === 'Victor Troll')?.suspended === true, 'admin sees who is suspended');
  ok((await api(O.token, '/api/admin/suspend', 'POST', { id: V.id, suspended: false })).json.suspended === false, 'admin lifts the suspension');
  ok((await names(B.token)).includes('Victor Troll'), 'visible again after lifting');
  ok((await api(V2.token, '/api/verify/start', 'POST', { email: 'victor@manchester.ac.uk' })).status === 200, 'email usable again after lifting');
  ok((await api(O.token, '/api/admin/suspend', 'POST', { id: B.id })).json.suspended === true, 'admin suspends someone directly');
  ok((await api(A.token, '/api/report', 'POST', { id: O.id, reason: 'spam' })).status === 200 && !(await meOf(O.token)).me.suspended, 'reports never suspend the admin');

  // --- Contact (no email key locally, so sending fails after checks pass)
  ok((await api(null, '/api/contact', 'POST', { message: 'hi' })).status === 400, 'contact: too short refused');
  ok((await api(null, '/api/contact', 'POST', { message: 'Hello there, I need help', email: 'nope' })).status === 400, 'contact: bad email refused');
  ok((await api(null, '/api/contact', 'POST', { message: 'Hello there, I need help', email: 'me@example.com' })).status === 502, 'contact: checks pass, send attempted');

  // --- App Review sandbox
  const W1 = await acct('Real Manc', 'real@manchester.ac.uk');
  const RV = (await reg('App Reviewer')).json; all.push(RV);
  ok((await api(RV.token, '/api/verify/start', 'POST', { email: 'test@gmail.com' })).status === 400, 'reviewer with an ordinary gmail is refused');
  const rs = await api(RV.token, '/api/verify/start', 'POST', { email: 'Review@Example.com' });
  ok(rs.status === 200 && !rs.json.devCode, 'review email accepted, no code emailed');
  ok((await api(RV.token, '/api/verify/check', 'POST', { code: '111111' })).status === 400, 'wrong review code refused');
  const rv = await api(RV.token, '/api/verify/check', 'POST', { code: '246810' });
  ok(rv.status === 200 && rv.json.me.verified && !rv.json.me.admin, 'reviewer verified with the review code');
  const rseen = await names(RV.token);
  ok(rseen.length === 2 && rseen.every((n) => n.includes('(demo)')), `reviewer only sees demo students: ${rseen.join(', ')}`);
  ok(rv.json.incoming.length === 1, 'a demo student has asked to be friends');
  ok(rv.json.flatmates.listings.length === 1, 'reviewer sees the demo flatmate listing only');
  ok(!(await names(W1.token)).some((n) => n.includes('demo') || n === 'App Reviewer'), 'real students never see reviewers or demo students');
  const priya = rv.json.flatmates.listings[0].personId;
  ok((await api(RV.token, '/api/friends/request', 'POST', { id: priya })).status === 200 && (await meOf(RV.token)).friends.includes(priya), 'demo student accepts a friend request at once');
  const wr = await ws(RV.token);
  const reply = new Promise((res) => wr.addEventListener('message', (e) => { const d = JSON.parse(e.data); if (d.type === 'message' && d.message.from === priya) res(d.message.text); }));
  ok((await sendOn(wr, priya, 'Is the room free?')).type === 'ack', 'reviewer can message a demo student');
  ok(/demo student/.test(await reply), 'demo student replies automatically');
  ok((await sendOn(wr, W1.id, 'hi')).type === 'error', 'reviewer can’t message real students');
  wr.close();
  const RV2 = (await reg('Second Reviewer')).json; all.push(RV2);
  await api(RV2.token, '/api/verify/start', 'POST', { email: 'review@example.com' });
  await api(RV2.token, '/api/verify/check', 'POST', { code: '246810' });
  ok((await meOf(RV2.token)).me.verified && (await meOf(RV.token)).me.verified, 'two review devices can both be signed in');
} finally {
  for (const a of all) if (a.token) await api(a.token, '/api/me', 'DELETE');
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exitCode = fails ? 1 : 0;
}
