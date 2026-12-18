// Groups: university communities, course groups, societies and private study groups. Same
// university only, real-time messages, no counts, blocking, reporting, running a group, your data.
import { api, cleanup, done, next, ok, reg, verify, ws } from './lib.mjs';

const make = async (name, email, course = 'BSc Maths', uni = 'University of Manchester', year = 'Year 1') => {
  const r = await reg(name, uni, course, year);
  await verify(r.token, email);
  return r;
};
const groups = async (t) => (await api(t, '/api/groups')).json;
const byKind = (list, kind) => list.find((g) => g.kind === kind);
const say = (t, gid, text, clientId) => api(t, `/api/groups/${gid}/messages`, 'POST', { text, clientId });

try {
  const A = await make('Ada Lovelace', 'ada@manchester.ac.uk', 'BSc Mathematics (Hons)');
  const B = await make('Ben Ng', 'ben@manchester.ac.uk', 'mathematics');
  const C = await make('Cara Diaz', 'cara@manchester.ac.uk', 'BA History');
  const D = await make('Dev Patel', 'dev@leeds.ac.uk', 'BSc Mathematics', 'University of Leeds');
  const E = await reg('Eve Unconfirmed');

  // Who is in what.
  const ga = await groups(A.token);
  const uniA = byKind(ga.groups, 'uni');
  const courseA = byKind(ga.groups, 'course');
  ok(uniA?.name === 'University of Manchester', 'joined the university community automatically');
  ok(courseA?.name === 'Mathematics · Year 1', 'and the course group, named without the degree letters');
  const gb = await groups(B.token);
  ok(byKind(gb.groups, 'uni')?.id === uniA.id && byKind(gb.groups, 'course')?.id === courseA.id, 'same course written differently: same course group');
  const gc = await groups(C.token);
  ok(byKind(gc.groups, 'uni')?.id === uniA.id && byKind(gc.groups, 'course')?.id !== courseA.id, 'another course: same community, own course group');
  const gd = await groups(D.token);
  ok(byKind(gd.groups, 'uni')?.id !== uniA.id && byKind(gd.groups, 'course')?.id !== courseA.id, 'another university: none of the same groups');
  ok((await groups(E.token)).groups.length === 0, 'unconfirmed email: no groups');
  ok((await api(E.token, '/api/groups', 'POST', { kind: 'society', name: 'Chess' })).json.code === 'verify', 'unconfirmed email: can’t make a group');
  ok(uniA.muted === true && uniA.unread === 0, 'big groups start quiet, with nothing unread');
  ok(!('members' in uniA) && !('count' in uniA) && !JSON.stringify(ga).match(/"(members|memberCount|count|followers|likes)"/), 'no member counts, followers or likes anywhere');

  // Real-time messages.
  const wa = await ws(A.token);
  const wb = await ws(B.token);
  const wd = await ws(D.token);
  ok(byKind(wa.snap.groups, 'uni')?.id === uniA.id, 'groups come with the live connection');
  const gotB = next(wb, 'group-message', (e) => e.gid === uniA.id);
  const gotD = next(wd, 'group-message', () => true, 800);
  const t0 = Date.now();
  const sent = await say(A.token, uniA.id, 'Anyone going to the library tonight?', 'c1');
  const eb = await gotB;
  ok(sent.status === 200 && eb?.message.text === 'Anyone going to the library tonight?' && eb.from?.name === 'Ada Lovelace', `message arrives for others at once (${Date.now() - t0} ms)`);
  ok(!(await gotD), 'another university doesn’t get it');
  ok((await say(A.token, uniA.id, 'Anyone going to the library tonight?', 'c1')).json.message.id === sent.json.message.id, 'a resend isn’t stored twice');
  ok((await api(D.token, `/api/groups/${uniA.id}`)).status === 404, 'another university can’t open it');
  ok((await say(D.token, uniA.id, 'hi')).status === 404, 'or write in it');
  ok(byKind((await groups(B.token)).groups, 'uni').unread === 1, 'unread count for others');
  const detail = (await api(B.token, `/api/groups/${uniA.id}`)).json;
  ok(detail.messages.length === 1 && detail.people.some((p) => p.id === A.id) && !detail.members, 'opening shows messages and who wrote them, not who is in it');
  ok(detail.people.find((p) => p.id === A.id)?.online === false, 'someone who isn’t your friend: you can’t see when they’re online');
  ok(byKind((await groups(B.token)).groups, 'uni').unread === 0, 'opening marks it read');
  ok((await say(A.token, uniA.id, '   ')).status === 400, 'empty message refused');

  // Societies.
  const soc = await api(A.token, '/api/groups', 'POST', { kind: 'society', name: 'Chess Society', about: 'Casual games on Thursdays.' });
  ok(soc.status === 200 && soc.json.group.role === 'owner' && !soc.json.group.code, 'a society is made, run by its maker');
  const sid = soc.json.group.id;
  ok((await api(C.token, '/api/groups', 'POST', { kind: 'society', name: 'chess   society' })).status === 409, 'no second society with the same name');
  const rude = ['f', 'uck'].join('');
  ok((await api(C.token, '/api/groups', 'POST', { kind: 'society', name: `${rude} club` })).status === 400, 'names with words that aren’t allowed refused');
  ok((await api(C.token, '/api/groups', 'POST', { kind: 'society', name: 'ab' })).status === 400, 'names need 3 letters');
  const discC = (await groups(C.token)).discover;
  ok(discC.some((g) => g.id === sid && g.owner?.name === 'Ada Lovelace'), 'others at the university can find it');
  ok(!(await groups(D.token)).discover.some((g) => g.id === sid), 'another university can’t');
  ok((await api(D.token, `/api/groups/${sid}/join`, 'POST')).status === 404, 'or join it');
  ok((await api(C.token, `/api/groups/${sid}/join`, 'POST')).json.group?.role === 'member', 'joining a society');
  const gotA = next(wa, 'group-message', (e) => e.gid === sid);
  await say(C.token, sid, 'Count me in for Thursday');
  ok((await gotA)?.from?.name === 'Cara Diaz', 'the society hears from new members');
  ok(!(await api(A.token, `/api/groups/${sid}`)).json.members, 'who is in a society isn’t listed');
  ok((await api(C.token, `/api/groups/${sid}`, 'PUT', { name: 'Hijacked' })).status === 403, 'only who runs it can rename it');
  ok((await api(A.token, `/api/groups/${sid}`, 'PUT', { name: 'Chess and Go Society' })).json.group?.name === 'Chess and Go Society', 'who runs it can rename it');

  // Removing someone.
  const cGone = await ws(C.token);
  const gone = next(cGone, 'group-gone', (e) => e.gid === sid);
  ok((await api(A.token, `/api/groups/${sid}/remove`, 'POST', { id: C.id })).status === 200, 'who runs it can remove someone');
  ok((await gone)?.reason === 'removed', 'they are told at once');
  ok((await say(C.token, sid, 'still here?')).status === 404, 'removed: can’t write');
  ok((await api(C.token, `/api/groups/${sid}/join`, 'POST')).json.code === 'removed', 'removed: can’t join again');
  ok(!(await groups(C.token)).discover.some((g) => g.id === sid), 'and it isn’t suggested to them');
  cGone.close();

  // Private study groups.
  const st = (await api(A.token, '/api/groups', 'POST', { kind: 'study', name: 'Linear Algebra revision' })).json.group;
  ok(/^[A-HJ-NP-Z2-9]{8}$/.test(st?.code || ''), 'a study group has an 8-letter invite code');
  ok(!(await groups(B.token)).discover.some((g) => g.id === st.id), 'study groups can’t be found');
  ok((await api(B.token, `/api/groups/${st.id}/join`, 'POST')).status === 403, 'or joined without the code');
  ok((await api(D.token, '/api/groups/join', 'POST', { code: st.code })).status === 404, 'the code doesn’t work at another university');
  ok((await api(B.token, '/api/groups/join', 'POST', { code: 'ABCD2345' })).status === 404, 'a wrong code doesn’t work');
  const joined = await api(B.token, '/api/groups/join', 'POST', { code: `${st.code.slice(0, 4).toLowerCase()}-${st.code.slice(4)}` });
  ok(joined.json.group?.id === st.id && joined.json.group.code === st.code, 'joined with the code (any case, with a dash)');
  const sd = (await api(B.token, `/api/groups/${st.id}`)).json;
  ok(sd.members?.length === 2 && sd.members[0].id === A.id && sd.members[0].owner === true, 'study group members see each other');
  const oldCode = st.code;
  const fresh = (await api(A.token, `/api/groups/${st.id}/code`, 'POST')).json.code;
  ok(fresh && fresh !== oldCode && (await api(C.token, '/api/groups/join', 'POST', { code: oldCode })).status === 404, 'a new code stops the old one working');
  let limited = false;
  for (let i = 0; i < 12; i++) if ((await api(E.token, '/api/groups/join', 'POST', { code: 'ZZZZ9999' })).status === 429) limited = true;
  // E isn't confirmed, so is turned away before guessing; a confirmed account is limited too.
  for (let i = 0; i < 12; i++) if ((await api(C.token, '/api/groups/join', 'POST', { code: 'ZZZZ9999' })).status === 429) limited = true;
  ok(limited, 'guessing codes is limited');

  // Mute, leave, come back.
  ok((await api(B.token, `/api/groups/${uniA.id}/mute`, 'POST', { muted: false })).json.muted === false && byKind((await groups(B.token)).groups, 'uni').muted === false, 'unmute a group');
  await api(B.token, `/api/groups/${uniA.id}/leave`, 'POST');
  let gB = await groups(B.token);
  ok(!byKind(gB.groups, 'uni') && gB.discover.some((g) => g.id === uniA.id), 'leaving the community: it’s offered to join again');
  ok(byKind((await groups(B.token)).groups, 'uni') === undefined, 'and stays left');
  await api(B.token, `/api/groups/${uniA.id}/join`, 'POST');
  ok(byKind((await groups(B.token)).groups, 'uni')?.id === uniA.id, 'joined again');

  // A new course means a new course group.
  await api(B.token, '/api/me', 'PUT', { course: 'BSc Physics' });
  gB = await groups(B.token);
  ok(byKind(gB.groups, 'course')?.name === 'Physics · Year 1' && byKind(gB.groups, 'course').id !== courseA.id, 'changing course moves your course group');

  // Deleting a message.
  const m2 = (await say(A.token, uniA.id, 'Oops, wrong chat')).json.message;
  const unsend = next(wb, 'group-unsend', (e) => e.id === m2.id);
  ok((await api(B.token, `/api/groups/${uniA.id}/messages/${m2.id}`, 'DELETE')).status === 403, 'can’t delete someone else’s message');
  ok((await api(A.token, `/api/groups/${uniA.id}/messages/${m2.id}`, 'DELETE')).status === 200 && !!(await unsend), 'deleting your message takes it away for everyone');

  // Admin.
  const O = await make('Owner Admin', 'owner@gmail.com');
  const leedsUni = byKind(gd.groups, 'uni');
  const dm = (await say(D.token, leedsUni.id, 'Leeds says hi')).json.message;
  const od = await api(O.token, `/api/groups/${leedsUni.id}`);
  ok(od.status === 200 && od.json.group.role === 'viewer' && od.json.messages.some((m) => m.id === dm.id), 'the admin can look into any university’s group');
  ok((await say(O.token, leedsUni.id, 'hello')).json.code === 'not-member', 'but doesn’t write there without joining');
  ok((await api(O.token, `/api/groups/${leedsUni.id}/messages/${dm.id}`, 'DELETE')).status === 200, 'and can delete any message');
  ok((await groups(O.token)).discover.some((g) => g.id === sid), 'the admin can find societies at every university');

  // Blocking and reporting.
  const before = (await say(A.token, uniA.id, 'Before the block')).json.message;
  await api(B.token, '/api/block', 'POST', { id: A.id, blocked: true });
  const quiet = next(wb, 'group-message', (e) => e.gid === uniA.id, 800);
  await say(A.token, uniA.id, 'After the block');
  ok(!(await quiet), 'blocked: their new messages don’t arrive');
  const bView = (await api(B.token, `/api/groups/${uniA.id}`)).json;
  ok(!bView.messages.some((m) => m.from === A.id), 'blocked: their messages are hidden both ways');
  ok(!(await api(A.token, `/api/groups/${uniA.id}`)).json.messages.some((m) => m.from === B.id), '(and yours from them)');
  ok((await api(B.token, `/api/groups/${uniA.id}/report`, 'POST', { message: before.id, reason: 'harassment', note: 'testing' })).status === 200, 'report a message');
  ok((await api(C.token, `/api/groups/${sid}/report`, 'POST', { reason: 'hate' })).status === 404, 'removed people can’t report from inside');
  ok((await api(B.token, `/api/groups/${uniA.id}/report`, 'POST', { reason: 'hate' })).status === 400, 'a university community is reported by its messages');
  const reps = (await api(O.token, '/api/admin/reports')).json.reports;
  const rep = reps.find((r) => r.about?.id === A.id);
  ok(rep?.context?.includes('University of Manchester') && rep.said?.[0]?.text === 'Before the block', 'the admin sees what was said and where');
  await api(B.token, '/api/block', 'POST', { id: A.id, blocked: false });

  // Running out of names, and slowing down.
  let slow = false;
  for (let i = 0; i < 22; i++) if ((await say(C.token, byKind(gc.groups, 'course').id, `msg ${i}`)).status === 429) slow = true;
  ok(slow, 'sending very fast is slowed down');

  // Your data.
  const ex = (await api(A.token, '/api/me/export')).json;
  ok(ex.groups?.some((g) => g.name === 'Chess and Go Society' && g.role === 'owner') && ex.groupMessages?.some((m) => m.text === 'Anyone going to the library tonight?'), 'your groups and group messages are in Download my data');

  // Deleting an account: messages go, groups pass on or end.
  const solo = (await api(A.token, '/api/groups', 'POST', { kind: 'study', name: 'Just me' })).json.group;
  await api(A.token, '/api/me', 'DELETE');
  const after = (await api(B.token, `/api/groups/${uniA.id}`)).json;
  ok(!after.messages.some((m) => m.from === A.id), 'a deleted account’s group messages are gone');
  const stAfter = (await api(B.token, `/api/groups/${st.id}`)).json;
  ok(stAfter.group?.role === 'owner', 'their study group passes to the next member');
  ok((await api(O.token, `/api/groups/${solo.id}`)).status === 404, 'a group with nobody left is deleted');
  ok((await api(O.token, `/api/groups/${sid}`)).status === 404, 'so is their society with nobody else in it');

  // Owner deletes a group.
  const g3 = (await api(B.token, '/api/groups', 'POST', { kind: 'society', name: 'Film Club' })).json.group;
  await api(C.token, `/api/groups/${g3.id}/join`, 'POST');
  ok((await api(C.token, `/api/groups/${g3.id}`, 'DELETE')).status === 403, 'only who runs it can delete it');
  ok((await api(B.token, `/api/groups/${g3.id}`, 'DELETE')).status === 200 && (await api(C.token, `/api/groups/${g3.id}`)).status === 404, 'deleting a group ends it for everyone');
  ok((await api(B.token, `/api/groups/${uniA.id}`, 'DELETE')).status === 403, 'nobody can delete a university community');

  for (const w of [wa, wb, wd]) w.close();
} finally {
  await cleanup();
  done();
}
