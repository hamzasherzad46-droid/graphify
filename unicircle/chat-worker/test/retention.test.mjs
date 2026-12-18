// Clean-up: accounts nobody opens are deleted; old reports and crash reports go. Run with tiny
// periods (a few seconds) in place of 2 years, 1 year and 90 days.
import { api, done, ok, reg, sleep, student, verify } from './lib.mjs';

const alive = async (t) => (await api(t, '/api/me')).status === 200;
/** Keep accounts in use (as opening the app does) for `ms`. */
const keepUsing = async (tokens, ms) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    for (const t of tokens) await api(t, '/api/me');
    await sleep(700);
  }
};

try {
  const A = await student('Ada Active', 'ada@manchester.ac.uk');
  const B = await student('Ben Busy', 'ben@manchester.ac.uk');
  const O = await reg('Owner Admin');
  await verify(O.token, 'owner@gmail.com');

  // Something to clean up.
  ok((await api(A.token, '/api/report', 'POST', { id: B.id, reason: 'spam' })).status === 200, 'a report is made');
  await api(A.token, '/api/client-error', 'POST', { message: 'Test crash', where: 'test' });
  ok((await api(O.token, '/api/admin/reports')).json.reports?.length === 1, 'the admin sees it');
  ok((await api(O.token, '/api/admin/errors')).json.errors?.length >= 1, 'and the crash report');

  const D = await reg('Dee Dormant');
  ok(await alive(D.token), 'a new account works');

  // Ada, Ben and the admin keep using UniCircle; Dee never opens it again.
  await keepUsing([A.token, B.token, O.token], 7000);
  ok(await alive(A.token) && await alive(B.token), 'accounts in use are kept');
  ok(!(await alive(D.token)), 'an account nobody opened for the whole period is deleted');
  ok((await api(O.token, '/api/admin/reports')).json.reports?.length === 0, 'old reports are deleted');
  ok(!(await api(O.token, '/api/admin/errors')).json.errors?.some((e) => e.message === 'Test crash'), 'old crash reports are deleted');
  const ex = (await api(A.token, '/api/me/export')).json;
  ok(typeof ex.account?.lastOpened === 'string', 'Download my data shows when the account was last opened');
} finally {
  done();
}
