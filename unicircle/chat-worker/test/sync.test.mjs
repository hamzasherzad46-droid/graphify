// Backup and sync of study data: who can back up, the latest change winning, deletions reaching
// other phones, large backups coming in parts, limits, privacy between accounts, export and delete.
import { api, cleanup, done, ok, reg, student } from './lib.mjs';

const now = Date.now();
const lecture = (id, title, t, extra = {}) => ({ kind: 'lectures', id, t, data: { id, title, transcript: 'Working memory holds information briefly.', highlights: [], ...extra } });
const push = (tok, changes) => api(tok, '/api/sync/push', 'POST', { changes });
const pull = (tok, since = 0) => api(tok, '/api/sync/pull', 'POST', { since });

try {
  const U = await reg('Una Unverified');
  ok((await push(U.token, [lecture('lec_1', 'A', now)])).json.code === 'verify', 'unconfirmed email: can’t back up');
  ok((await pull(null)).status === 401, 'signed out: 401');

  const A = await student('Ada', 'ada@manchester.ac.uk');
  const p1 = await push(A.token, [lecture('lec_1', 'Memory', now), { kind: 'modules', id: 'mod_1', t: now, data: { id: 'mod_1', name: 'Psychology' } }, { kind: 'decks', id: 'deck_1', t: now, data: { id: 'deck_1', cards: [] } }]);
  ok(p1.status === 200 && p1.json.applied.length === 3 && p1.json.rev === 3, 'three items backed up');
  let r = await pull(A.token, 0);
  ok(r.json.items.length === 3 && r.json.rev === 3 && r.json.items[0].data.title === 'Memory', 'a new phone gets all three');

  // The latest change wins.
  const older = await push(A.token, [lecture('lec_1', 'Old title', now - 60_000)]);
  ok(older.json.older.length === 1 && older.json.applied.length === 0, 'an older change is ignored');
  const newer = await push(A.token, [lecture('lec_1', 'New title', now + 1000)]);
  ok(newer.json.applied.length === 1 && newer.json.rev === 4, 'a newer change wins');
  r = await pull(A.token, 3);
  ok(r.json.items.length === 1 && r.json.items[0].data.title === 'New title', 'other phones get only what changed');

  // Deleting.
  await push(A.token, [{ kind: 'decks', id: 'deck_1', t: now + 2000, deleted: true }]);
  r = await pull(A.token, 4);
  ok(r.json.items.length === 1 && r.json.items[0].deleted === true && !r.json.items[0].data, 'deletions reach other phones');

  // Checks on what's sent.
  ok((await push(A.token, [{ kind: 'money', id: 'x', t: now, data: { a: 1 } }])).status === 400, 'only study data can be backed up (not Money)');
  ok((await push(A.token, [{ kind: 'lectures', id: 'x', t: now, data: [1] }])).status === 400, 'items must be objects');
  ok((await push(A.token, [lecture('lec_big', 'Big', now, { transcript: 'x'.repeat(410_000) })])).json.code === 'too-large', 'one item over 400 KB: refused');

  // A big backup comes back in parts.
  const big = Array.from({ length: 4 }, (_, i) => lecture(`lec_b${i}`, `Big ${i}`, now, { transcript: 'y'.repeat(300_000) }));
  ok((await push(A.token, big.slice(0, 2))).status === 200 && (await push(A.token, big.slice(2))).status === 200, 'large lectures backed up');
  let all = [];
  let since = 0;
  let parts = 0;
  for (;;) {
    const x = (await pull(A.token, since)).json;
    all = all.concat(x.items);
    since = x.rev;
    parts++;
    if (!x.more) break;
  }
  ok(parts >= 2 && new Set(all.map((i) => i.id)).size === 7, `a large backup comes back in ${parts} parts, nothing missed`);

  // Another student can't see it.
  const B = await student('Ben', 'ben@manchester.ac.uk');
  ok((await pull(B.token, 0)).json.items.length === 0, 'another student sees none of it');

  // Quota.
  const Q = await student('Quinn', 'quinn@manchester.ac.uk');
  let full = null;
  for (let i = 0; i < 40 && !full; i++) {
    const res = await push(Q.token, [lecture(`q${i}a`, 'q', now, { transcript: 'z'.repeat(390_000) }), lecture(`q${i}b`, 'q', now, { transcript: 'z'.repeat(390_000) })]);
    if (res.status !== 200) full = res;
  }
  ok(full && full.status === 413 && full.json.code === 'quota', 'backup full at 25 MB');
  ok((await push(Q.token, [{ kind: 'lectures', id: 'q0a', t: now + 5000, deleted: true }])).status === 200, 'deleting still works when full');

  // Download my data, then delete.
  const ex = (await api(A.token, '/api/me/export')).json;
  ok(ex.studyBackup && ex.studyBackup.lectures.some((l) => l.title === 'New title') && ex.studyBackup.modules.length === 1 && !ex.studyBackup.decks, 'export includes the backup (deleted items left out)');
  ok((await api(A.token, '/api/me', 'DELETE')).status === 200, 'account deleted');
  const A2 = await student('Ada Again', 'ada2@manchester.ac.uk');
  ok((await pull(A2.token, 0)).json.items.length === 0, 'a new account starts with an empty backup');
} finally {
  await cleanup();
  done();
}
