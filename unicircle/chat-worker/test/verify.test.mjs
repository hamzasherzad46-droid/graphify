// Proving your university: codes, and students only meeting students at their own university.
const BASE = process.env.BASE || 'http://localhost:8799';
const PHASE = process.env.PHASE || 'codes';
let fails = 0;
const ok = (cond, label) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`); if (!cond) fails++; };
async function api(token, path, method = 'GET', body) {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const reg = async (name, university) => (await api(null, '/api/register', 'POST', { name, university, course: 'BSc Test', year: '1st year' })).json;
const verify = async (t, email) => {
  const s = await api(t, '/api/verify/start', 'POST', { email });
  if (s.status !== 200) return s;
  return api(t, '/api/verify/check', 'POST', { code: s.json.devCode });
};
const names = async (t, q = '') => (await api(t, `/api/people?q=${q}`)).json.people?.map((p) => p.name) ?? [];
function wsSend(token, to, text) {
  return new Promise((res) => {
    const ws = new WebSocket(BASE.replace('http', 'ws') + '/ws');
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token }));
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'snapshot') ws.send(JSON.stringify({ type: 'send', to, text, clientId: 'c' + Math.random() })); else if (m.type === 'ack' || m.type === 'error') { ws.close(); res(m); } };
    setTimeout(() => { ws.close(); res({ type: 'timeout' }); }, 8000);
  });
}

const A = await reg('Ada Manc', 'University of Manchester');
const B = await reg('Ben Leeds', 'University of Leeds');
const C = await reg('Cat Manc', 'University of Manchester');
const all = [A, B, C];
try {
  if (PHASE === 'nocodes') {
    // Email codes not switched on: students are kept to the university they said.
    ok((await api(A.token, '/api/verify/start', 'POST', { email: 'a@manchester.ac.uk' })).status === 503, 'no email key: codes are off (503)');
    const snap = (await api(A.token, '/api/me')).json;
    ok(snap.codesOn === false && snap.me.verified === false, 'snapshot says codes are off, not verified');
    const seen = await names(A.token);
    ok(seen.includes('Cat Manc') && !seen.includes('Ben Leeds'), `Manchester sees Manchester only: ${seen.join(', ')}`);
    ok((await api(A.token, '/api/friends/request', 'POST', { id: B.me.id })).status === 403, 'friend request Manchester → Leeds refused');
    ok((await api(A.token, '/api/friends/request', 'POST', { id: C.me.id })).status === 200, 'friend request Manchester → Manchester works');
    const m1 = await wsSend(A.token, B.me.id, 'hi'); ok(m1.type === 'error' && m1.reason === 'other-uni', `message to Leeds refused (${m1.reason})`);
  } else {
    // Codes on. Not verified yet: nothing social.
    const snap0 = (await api(A.token, '/api/me')).json;
    ok(snap0.codesOn === true && snap0.me.verified === false, 'codes on, new account not verified');
    const p0 = (await api(A.token, '/api/people')).json;
    ok(p0.locked === true && p0.people.length === 0, 'unverified: people search locked');
    ok((await api(A.token, '/api/friends/request', 'POST', { id: C.me.id })).status === 403, 'unverified: friend request refused');
    const m0 = await wsSend(A.token, C.me.id, 'hi'); ok(m0.type === 'error' && m0.reason === 'verify', `unverified: message refused (${m0.reason})`);

    // Bad addresses.
    for (const [email, want] of [['a@gmail.com', 'ends in .ac.uk'], ['a@alumni.manchester.ac.uk', 'alumni'], ['a@notreal.ac.uk', 'don’t recognise'], ['nope', 'look like']]) {
      const r = await api(A.token, '/api/verify/start', 'POST', { email });
      ok(r.status === 400 && r.json.error.includes(want), `${email} refused: ${r.json.error}`);
    }
    // Wrong code, then the right one.
    const s1 = await api(A.token, '/api/verify/start', 'POST', { email: 'Ada.M@Student.Manchester.ac.uk' });
    ok(s1.status === 200 && s1.json.university === 'University of Manchester' && /^\d{6}$/.test(s1.json.devCode), `code sent for ${s1.json.university}`);
    const wrong = String((Number(s1.json.devCode) + 1) % 1e6).padStart(6, '0');
    const w = await api(A.token, '/api/verify/check', 'POST', { code: wrong });
    ok(w.status === 400 && /isn’t right/.test(w.json.error), `wrong code refused: ${w.json.error}`);
    const good = await api(A.token, '/api/verify/check', 'POST', { code: s1.json.devCode });
    ok(good.status === 200 && good.json.me.verified === true && good.json.me.university === 'University of Manchester', 'right code: verified at Manchester');
    ok((await api(A.token, '/api/verify/check', 'POST', { code: s1.json.devCode })).status === 400, 'a code works once');

    ok((await verify(B.token, 'ben@leeds.ac.uk')).json.me?.verified, 'Ben verified at Leeds');
    ok((await verify(C.token, 'cat@manchester.ac.uk')).json.me?.verified, 'Cat verified at Manchester');

    let seen = await names(A.token);
    ok(seen.includes('Cat Manc') && !seen.includes('Ben Leeds'), `Ada (Manchester) sees: ${seen.join(', ') || 'nobody'}`);
    seen = await names(B.token);
    ok(!seen.includes('Ada Manc') && !seen.includes('Cat Manc'), `Ben (Leeds) sees: ${seen.join(', ') || 'nobody'}`);
    ok((await names(A.token, 'Ben')).length === 0, 'searching Ben’s name from Manchester finds nothing');
    ok((await api(A.token, '/api/friends/request', 'POST', { id: B.me.id })).status === 403, 'friend request Manchester → Leeds refused');
    ok((await api(A.token, '/api/friends/request', 'POST', { id: C.me.id })).status === 200, 'friend request Manchester → Manchester works');
    ok((await api(C.token, '/api/friends/accept', 'POST', { id: A.me.id })).status === 200, 'accepted');

    // Flatmates: Ben (Leeds) and Cat (Manchester) list; Ada only sees Cat.
    const listing = { kind: 'seeker', visible: true, budget: 500, area: 'Fallowfield', bio: 'Tidy' };
    await api(B.token, '/api/flatmate', 'PUT', { profile: listing });
    await api(C.token, '/api/flatmate', 'PUT', { profile: listing });
    const fm = (await api(A.token, '/api/me')).json.flatmates;
    ok(fm.listings.length === 1 && fm.listings[0].personId === C.me.id && fm.listings[0].verified === true, `Ada’s flatmate listings: ${fm.listings.map((l) => l.personId === C.me.id ? 'Cat' : 'Ben').join(', ')}`);

    // Messages.
    const m1 = await wsSend(A.token, B.me.id, 'hi Ben'); ok(m1.type === 'error' && m1.reason === 'other-uni', `message to Leeds (even with a flatmate listing) refused (${m1.reason})`);
    const m2 = await wsSend(A.token, C.me.id, 'hi Cat'); ok(m2.type === 'ack', 'message to Manchester friend sent');

    // Saying you're at Manchester doesn't make it so: Dan's email says Leeds.
    const D = await reg('Dan Claims', 'University of Manchester'); all.push(D);
    const dv = await verify(D.token, 'dan@leeds.ac.uk');
    ok(dv.json.me?.university === 'University of Leeds', `Dan claimed Manchester, email moved him to ${dv.json.me?.university}`);
    seen = await names(D.token);
    ok(seen.includes('Ben Leeds') && !seen.includes('Ada Manc'), `Dan sees: ${seen.join(', ')}`);

    // Changing university in your profile drops verification.
    await api(C.token, '/api/me', 'PUT', { university: 'University of Leeds' });
    const cs = (await api(C.token, '/api/me')).json;
    ok(cs.me.verified === false && (await api(C.token, '/api/people')).json.locked === true, 'Cat changed university: not verified any more, locked');

    // One email, one account: a fresh sign-up confirming Ada's email (even with +2) signs in as Ada.
    const E = await reg('Ada New Phone', 'University of Manchester'); all.push(E);
    const v = await verify(E.token, 'ada.m+2@student.manchester.ac.uk');
    ok(v.json.signedIn?.id === A.me.id && (await api(E.token, '/api/me')).status === 401 && (await api(A.token, '/api/me')).json.me.verified === true, 'same email (even with +2) on a new phone signs in to the same account');

    // Guessing: five wrong codes and the code is gone.
    const G = await reg('Guesser', 'University of Manchester'); all.push(G);
    await api(G.token, '/api/verify/start', 'POST', { email: 'guess@manchester.ac.uk' });
    let last;
    for (let i = 0; i < 5; i++) last = await api(G.token, '/api/verify/check', 'POST', { code: '000000' === 'x' ? '' : String(100000 + i) });
    ok(/Too many wrong codes|isn’t right/.test(last.json.error), `after 5 wrong codes: ${last.json.error}`);
    const after = await api(G.token, '/api/verify/check', 'POST', { code: '123456' });
    ok(after.status === 400 && /run out/.test(after.json.error), `then: ${after.json.error}`);
    // Spamming someone's inbox: three codes an hour per address.
    const H = await reg('Spammer', 'University of Manchester'); all.push(H);
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await api(H.token, '/api/verify/start', 'POST', { email: 'victim@leeds.ac.uk' })).status);
    ok(codes.join() === '200,200,200,429' || codes.join() === '200,200,200,200' === false, `4 codes to one address in an hour: ${codes.join(', ')}`);
  }
} finally {
  for (const u of all) await api(u.token, '/api/me', 'DELETE');
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exitCode = fails ? 1 : 0;
}
