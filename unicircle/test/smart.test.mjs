/** Smart reminders: when they come, what they say, and above all when they stay quiet. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, deck, essay, exam, focus, lesson, plus, student } from './study-helpers.mjs';
import { askAboutBreak, easterSunday, likelyBreak, moneyNudges, spaced, studyNudges } from '../src/lib/smart.ts';
import { check, flow, money, spend } from './helpers.mjs';

const NOW = at('2027-01-11', 8); // Monday, 8am
const steps = [{ id: 'm1', title: 'Write the introduction', done: false }];
const when = (n) => new Date(n.at).toString().slice(0, 21);
const list = (x, now = NOW) => studyNudges(student(x), now);

test('comes in the gap between two classes, and says what to do with it', () => {
  const [n] = list({ sessions: [lesson('Lecture', 0, '10:00', '11:00'), lesson('Seminar', 0, '14:00', '15:00')], assignments: [essay('Memory essay', plus(NOW, 3, 12), 6, { milestones: steps })] });
  assert.equal(when(n), 'Mon Jan 11 2027 11:10');
  assert.equal(n.title, 'You’re free until 13:50');
  assert.equal(n.body, '50 minutes on Memory essay: write the introduction. Essay due Thursday.');
  assert.equal(n.url, '/study-plan');
});

test('no classes: mid-morning, about what’s due', () => {
  const [n] = list({ assignments: [essay('Memory essay', plus(NOW, 3, 12), 6, { milestones: steps })] });
  assert.equal(when(n), 'Mon Jan 11 2027 10:30');
  assert.equal(n.title, 'Essay due Thursday');
  assert.equal(n.body, '50 minutes today keeps it easy: write the introduction.');
});

test('learns when they usually study', () => {
  const evenings = [2, 4, 6, 8, 10].map((k) => focus(plus(NOW, -k, 18, 0), 25));
  const [n] = list({ assignments: [essay('A', plus(NOW, 3, 12), 6)], focus: evenings });
  assert.equal(when(n), 'Mon Jan 11 2027 18:00');
  assert.equal(n.title, 'Your usual study time');
});

test('someone who already studies most days is left an hour to do it themselves', () => {
  const daily = [1, 2, 3, 4, 5].map((k) => focus(plus(NOW, -k, 18, 0), 25));
  const [n] = list({ assignments: [essay('A', plus(NOW, 3, 12), 6)], focus: daily });
  assert.equal(when(n), 'Mon Jan 11 2027 19:00');
  assert.equal(n.title, 'Still time to study today');
});

test('quiet once they’ve studied today', () => {
  const ns = list({ assignments: [essay('A', plus(NOW, 3, 12), 6)], focus: [focus(at('2027-01-11', 7), 25)] });
  assert.ok(ns.length && !ns.some((n) => n.id === 's:2027-01-11'));
});

test('quiet on days off, when nothing’s due, and once it’s handed in', () => {
  const mondays = (hours) => list({ studyPrefs: { off: [0] }, assignments: [essay('A', plus(NOW, 9, 12), hours)] }).filter((n) => new Date(n.at).getDay() === 1).length;
  assert.equal(mondays(3), 0);
  assert.equal(mondays(6), 1); // two days before, six hours to go: the day off has to give
  assert.deepEqual(list({}), []);
  assert.deepEqual(list({ assignments: [essay('A', plus(NOW, 3, 12), 6, { submitted: true })] }), []);
  assert.deepEqual(list({ exams: [exam('E', plus(NOW, 110, 9), 8)] }).filter((n) => n.at < +plus(NOW, 14)), []);
});

test('never more than one a day, never in a class, never early or late', () => {
  for (let k = 0; k < 200; k++) {
    const r = (n) => (k * 7919 + n * 104729) % 97;
    const sessions = [0, 1, 2, 3, 4].flatMap((d) => (r(d) % 3 ? [lesson(`a${d}`, d, `${String(9 + (r(d + 9) % 5)).padStart(2, '0')}:00`, `${14 + (r(d + 3) % 3)}:00`), lesson(`b${d}`, d, '17:00', `${18 + (r(d + 5) % 3)}:00`)] : []));
    const s = { sessions, assignments: [essay('A', plus(NOW, 2 + (r(1) % 12), 12), 1 + (r(2) % 20))], exams: [exam('E', plus(NOW, 5 + (r(4) % 20), 9), 5)], focus: r(6) % 2 ? [1, 3, 5, 7, 9].map((d) => focus(plus(NOW, -d, 7 + (r(8) % 16), 0), 25)) : [], studyPrefs: { off: r(7) % 2 ? [6] : [] } };
    const ns = list(s);
    assert.equal(new Set(ns.map((n) => n.id)).size, ns.length);
    assert.equal(new Set(ns.map((n) => new Date(n.at).toDateString())).size, ns.length);
    for (const n of ns) {
      const d = new Date(n.at);
      const min = d.getHours() * 60 + d.getMinutes();
      assert.ok(min >= 540 && min <= 1230, `${k}: ${d}`);
      const on = sessions.find((c) => c.day === (d.getDay() + 6) % 7 && min >= Number(c.start.slice(0, 2)) * 60 && min < Number(c.end.slice(0, 2)) * 60);
      assert.equal(on, undefined, `${k}: during ${on?.id} on ${d}`);
      assert.ok(n.title.length <= 120 && n.body.length <= 200, n.body);
      assert.ok(!/undefined|NaN|null/.test(n.title + n.body), n.title + n.body);
    }
  }
});

test('thins out when it isn’t helping, but not when something’s due', () => {
  const far = list({ exams: [exam('E', plus(NOW, 60, 9), 30)] }).filter((n) => !/^Your week/.test(n.title));
  assert.deepEqual(far.map((n) => (new Date(n.at) - NOW) / 864e5 | 0), [0, 2, 5, 10, 17]);
  const near = list({ assignments: [essay('A', plus(NOW, 6, 12), 10)] }).map((n) => (new Date(n.at) - NOW) / 864e5 | 0);
  assert.ok([3, 4, 5].every((d) => near.includes(d)), String(near));
});

test('Sunday evening: the week ahead', () => {
  const sun = at('2027-01-10', 8);
  const [n] = list({ assignments: [essay('Memory essay', plus(sun, 4, 12), 6)], exams: [exam('Stats exam', plus(sun, 6, 9), 4)] }, sun);
  assert.equal(when(n), 'Sun Jan 10 2027 18:00');
  assert.equal(n.title, 'Your week: 2 deadlines');
  assert.match(n.body, /^Memory essay Thu, Stats exam Sat\. About \dh?.* a day covers it\.$/);
});

test('flashcards only when there are enough to be worth it', () => {
  assert.equal(list({ decks: [deck('D', 12, at('2027-01-10'))] })[0].title, '12 flashcards due');
  assert.deepEqual(list({ decks: [deck('D', 2, at('2027-01-10'))] }), []);
});

test('a holiday moves reminders out of class gaps that aren’t there', () => {
  const s = { sessions: [lesson('L', 0, '10:00', '11:00'), lesson('S', 0, '14:00', '15:00')], assignments: [essay('A', plus(NOW, 3, 12), 6)], breaks: [{ id: 'b', from: '2027-01-01', to: '2027-01-15' }] };
  assert.equal(when(list(s)[0]), 'Mon Jan 11 2027 10:30');
});

test('money: no amounts ever, and on the web no names either', () => {
  const m = money({ checks: [check(600, '2027-01-11', 7)], foodWeekly: 30, flows: [flow('Rent', 'out', 450, '2027-01-14'), flow('Student loan', 'in', 3210, '2027-01-18'), flow('Spotify', 'out', 6, '2027-01-13')], spends: [spend(20, '2027-01-11', 7)] });
  const phone = moneyNudges(m, NOW, true);
  assert.deepEqual(phone.map((n) => [when(n), n.title]), [
    ['Wed Jan 13 2027 18:00', 'Rent leaves tomorrow'],
    ['Mon Jan 18 2027 09:30', 'Student loan due today'],
  ]);
  const web = moneyNudges(m, NOW, false);
  assert.deepEqual(web.map((n) => n.title), ['A bill leaves tomorrow', 'Money due in today']);
  for (const n of web) assert.ok(!/\d|£|rent|loan|spotify/i.test(n.title + n.body), n.title + n.body);
  for (const n of phone) assert.ok(!/£|\d/.test(n.title + n.body), n.body);
});

test('money: at most three a week and one a day, and nothing without a balance', () => {
  const flows = Array.from({ length: 10 }, (_, i) => flow(`Bill ${i}`, 'out', 40, `2027-01-${12 + i}`));
  const ns = moneyNudges(money({ checks: [check(600, '2027-01-11', 7)], flows }), NOW, true);
  for (const n of ns) assert.ok(ns.filter((x) => Math.abs(x.at - n.at) < 6.5 * 864e5).length <= 6);
  assert.ok(ns.length <= 6 && new Set(ns.map((n) => n.id)).size === ns.length);
  assert.deepEqual(moneyNudges(money({ flows }), NOW, true), []);
  assert.equal(moneyNudges(money({ checks: [check(600, '2027-01-11', 7)] }), NOW, true)[0].title, 'Is your balance still right?');
});

test('gives way to a deadline reminder at the same time', () => {
  const n = [{ id: 's:1', at: 1_000_000_000, title: '', body: '', url: '' }];
  assert.equal(spaced(n, [{ at: 1_000_000_000 + 10 * 60_000 }]).length, 0);
  assert.equal(spaced(n, [{ at: 1_000_000_000 + 40 * 60_000 }]).length, 1);
});

test('holidays: Easter to the day, and only asks when there are weekly classes to stop', () => {
  assert.deepEqual([2026, 2027, 2028, 2030].map((y) => easterSunday(y).toDateString()), ['Sun Apr 05 2026', 'Sun Mar 28 2027', 'Sun Apr 16 2028', 'Sun Apr 21 2030']);
  assert.equal(likelyBreak(at('2026-12-24')).back.toDateString(), 'Mon Jan 11 2027');
  assert.equal(likelyBreak(at('2027-01-03')).back.toDateString(), 'Mon Jan 11 2027');
  assert.equal(likelyBreak(at('2027-03-26')).name, 'Easter');
  assert.equal(likelyBreak(at('2027-07-20')).back.toDateString(), 'Mon Sep 20 2027');
  assert.equal(likelyBreak(at('2027-02-10')), null);
  const s = student({ sessions: [lesson('L', 0, '10:00', '11:00')] });
  assert.equal(askAboutBreak(s, at('2026-12-24')).name, 'Christmas');
  assert.equal(askAboutBreak(student(), at('2026-12-24')), null);
  assert.equal(askAboutBreak({ ...s, breaks: [{ id: 'b', from: '2026-12-19', to: '2027-01-10' }] }, at('2026-12-24')), null);
});
