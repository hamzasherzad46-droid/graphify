// Fetching a university timetable link for the web app: only calendars, only public https links
// (a stand-in university on this computer is allowed for the test), size and time limits, nothing kept.
import http from 'node:http';
import { api, cleanup, done, ok, reg } from './lib.mjs';
import { calendarUrlOk } from '../src/calendar.js';

const PORT = Number(process.env.CAL_PORT || 12115);
const ORIGIN = `http://localhost:${PORT}`;
const ICS = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nSUMMARY:PSY1001 Lecture\r\nDTSTART:20270111T100000Z\r\nDTEND:20270111T110000Z\r\nRRULE:FREQ=WEEKLY;COUNT=10\r\nLOCATION:Stopford 1\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
let hits = 0;
const uni = http.createServer((req, res) => {
  hits++;
  if (req.url === '/me.ics') return res.writeHead(200, { 'Content-Type': 'text/calendar' }), res.end('\uFEFF' + ICS);
  if (req.url === '/moved') return res.writeHead(302, { Location: '/me.ics' }), res.end();
  if (req.url === '/sneaky') return res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data' }), res.end();
  if (req.url === '/page') return res.writeHead(200, { 'Content-Type': 'text/html' }), res.end('<html>Log in</html>');
  if (req.url === '/gone') return res.writeHead(404), res.end();
  if (req.url === '/huge') {
    res.writeHead(200, { 'Content-Type': 'text/calendar' });
    res.write('BEGIN:VCALENDAR\r\n');
    const chunk = 'X'.repeat(64 * 1024);
    let n = 0;
    const more = () => { while (n++ < 60) if (!res.write(chunk)) return res.once('drain', more); res.end(); };
    return more();
  }
  res.writeHead(500);
  res.end();
});
await new Promise((r) => uni.listen(PORT, r));

try {
  // Which links are accepted at all (no server needed).
  for (const good of ['https://timetable.manchester.ac.uk/ical/abc123.ics', 'webcal://outlook.office365.com/owa/calendar/x/reachcalendar.ics', 'webcals://example.ac.uk/feed'])
    ok(!!calendarUrlOk(good), `accepted: ${good.slice(0, 40)}`);
  for (const bad of ['http://example.ac.uk/feed.ics', 'https://localhost/feed', 'https://127.0.0.1/feed', 'https://[::1]/feed', 'https://10.0.0.8/x', 'https://2130706433/x', 'https://0x7f000001/x', 'https://intranet/feed', 'https://example.ac.uk:8443/feed', 'https://user:pass@example.ac.uk/feed', 'ftp://example.ac.uk/feed', 'not a link', 'https://printer.local/x'])
    ok(!calendarUrlOk(bad), `refused: ${bad}`);

  ok((await api(null, '/api/calendar/fetch', 'POST', { url: `${ORIGIN}/me.ics` })).status === 401, 'needs an account');
  const A = await reg('Cal Tester');
  const r = await api(A.token, '/api/calendar/fetch', 'POST', { url: `${ORIGIN}/me.ics` });
  ok(r.status === 200 && r.json.text.startsWith('BEGIN:VCALENDAR') && r.json.text.includes('PSY1001'), 'fetches the calendar (and drops the byte-order mark)');
  ok((await api(A.token, '/api/calendar/fetch', 'POST', { url: `${ORIGIN}/moved` })).json.text?.includes('PSY1001'), 'follows a redirect to an allowed address');
  const sneaky = await api(A.token, '/api/calendar/fetch', 'POST', { url: `${ORIGIN}/sneaky` });
  ok(sneaky.status === 502 && sneaky.json.code === 'unreachable', 'won’t follow a redirect to a private address');
  const page = await api(A.token, '/api/calendar/fetch', 'POST', { url: `${ORIGIN}/page` });
  ok(page.status === 422 && page.json.code === 'not-calendar', 'a web page isn’t passed back');
  const gone = await api(A.token, '/api/calendar/fetch', 'POST', { url: `${ORIGIN}/gone` });
  ok(gone.status === 502 && gone.json.code === 'gone' && /fresh link/.test(gone.json.error), 'a dead link: says to copy a fresh one');
  const huge = await api(A.token, '/api/calendar/fetch', 'POST', { url: `${ORIGIN}/huge` });
  ok(huge.status === 413, 'over 3 MB: refused');
  const bad = await api(A.token, '/api/calendar/fetch', 'POST', { url: 'http://example.com/feed.ics' });
  ok(bad.status === 400 && bad.json.code === 'bad-link', 'a plain http link: refused before fetching');
  ok((await api(A.token, '/api/calendar/fetch', 'POST', { url: 'https://127.0.0.1/x' })).status === 400, 'an IP address: refused');

  // Nothing is kept: not in Download my data.
  const exp = JSON.stringify((await api(A.token, '/api/me/export')).json);
  ok(!exp.includes('me.ics') && !exp.includes('PSY1001'), 'nothing kept: the link and timetable aren’t in Download my data');

  // A few an hour per student.
  let limited = false;
  for (let i = 0; i < 30 && !limited; i++) limited = (await api(A.token, '/api/calendar/fetch', 'POST', { url: `${ORIGIN}/me.ics` })).status === 429;
  ok(limited, 'too many syncs in an hour: told to wait');
} finally {
  await cleanup();
  uni.close();
  done();
}
