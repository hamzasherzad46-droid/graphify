/** The box on Today: what each line a student might type comes out as. "Now" is Wednesday 13 January 2027, 10:00. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at } from './study-helpers.mjs';
import { parseQuick } from '../src/lib/quick-add.ts';

const NOW = at('2027-01-13', 10);
const MODS = [
  { id: 'soc', code: 'PSYC20021', name: 'Social Psychology' },
  { id: 'cog', code: 'PSYC20031', name: 'Cognitive Psychology' },
  { id: 'sta', code: 'STAT10011', name: 'Statistics' },
  { id: 'law', code: 'LAW1', name: 'Contract Law' },
];
const q = (t) => parseQuick(t, NOW, MODS);
/** Only checks what's named. */
const is = (text, want) => {
  const got = q(text);
  for (const [k, v] of Object.entries(want)) assert.deepEqual(got?.[k], v, `"${text}": ${k} is ${JSON.stringify(got?.[k])}, not ${JSON.stringify(v)}\n${JSON.stringify(got)}`);
};

test('spending', () => {
  is('£6 lunch', { kind: 'spend', amount: 6, title: 'Lunch', day: null, food: undefined });
  is('lunch £6.50', { kind: 'spend', amount: 6.5, title: 'Lunch' });
  is('spent 12 on drinks', { kind: 'spend', amount: 12, title: 'Drinks' });
  is('I spent £1,200 on a laptop', { kind: 'spend', amount: 1200, title: 'A laptop' });
  is('tesco £23.40', { kind: 'spend', amount: 23.4, food: true, title: 'Tesco' });
  is('80p banana', { kind: 'spend', amount: 0.8, title: 'Banana' });
  is('5 quid coffee', { kind: 'spend', amount: 5, title: 'Coffee' });
  is('£9 taxi last night', { kind: 'spend', amount: 9, title: 'Taxi', day: -1 });
  is('£4 coffee today', { kind: 'spend', amount: 4, title: 'Coffee' });
  is('£7', { kind: 'spend', amount: 7, title: '' });
});

test('asking before buying', () => {
  is('can I afford £40', { kind: 'afford', amount: 40, title: '' });
  is('can i afford a £40 ticket', { kind: 'afford', amount: 40, title: 'A ticket' });
  is('afford 25?', { kind: 'afford', amount: 25 });
  is('could I buy £60 trainers', { kind: 'afford', amount: 60, title: 'Trainers' });
});

test('a new bank balance', () => {
  is('balance 312.40', { kind: 'balance', amount: 312.4 });
  is('bal £80', { kind: 'balance', amount: 80 });
  is('£45 in my account', { kind: 'balance', amount: 45 });
});

test('coursework', () => {
  is('essay due fri 5pm', { kind: 'coursework', coursework: 'Essay', day: 2, time: '17:00', title: 'Essay' });
  is('Social psychology essay due 29 jan 2000 words', { kind: 'coursework', day: 16, words: 2000, moduleId: 'soc', title: 'Social psychology essay' });
  is('stats lab report due next friday', { kind: 'coursework', coursework: 'Lab report', day: 9, moduleId: 'sta', title: 'Stats lab report' });
  is('contract law presentation 3 feb 2pm', { kind: 'coursework', coursework: 'Presentation', day: 21, time: '14:00', moduleId: 'law', title: 'Contract law presentation' });
  is('10k word dissertation due 30 april', { kind: 'coursework', coursework: 'Dissertation', words: 10000, day: 107, title: 'Dissertation' });
  is('problem sheet due tomorrow at noon', { kind: 'coursework', coursework: 'Problem set', day: 1, time: '12:00', title: 'Problem sheet' });
  is('essay due midnight sunday', { kind: 'coursework', day: 4, time: '23:59', title: 'Essay' });
  is('PSYC20031 report due 01/02', { kind: 'coursework', moduleId: 'cog', day: 19 });
});

test('exams', () => {
  is('statistics exam 25 jan 9:30', { kind: 'exam', day: 12, time: '09:30', moduleId: 'sta', title: 'Statistics exam' });
  is('law midterm on the 28th at 2pm', { kind: 'exam', day: 15, time: '14:00', moduleId: 'law', title: 'Law midterm' });
  is('stats test friday', { kind: 'exam', day: 2, moduleId: 'sta' });
  is('book eye test friday', { kind: 'reminder', day: 2, title: 'Book eye test' });
});

test('reminders, which is everything else', () => {
  is('call mum tomorrow 6pm', { kind: 'reminder', title: 'Call mum', day: 1, time: '18:00' });
  is('remind me to return library books on friday', { kind: 'reminder', title: 'Return library books', day: 2, time: undefined });
  is('buy milk', { kind: 'reminder', title: 'Buy milk', day: null, also: [] });
  is('gym every monday 7am', { kind: 'reminder', title: 'Gym', repeat: 'weekly', day: 5, time: '07:00' });
  is('take tablets every day at 9', { kind: 'reminder', title: 'Take tablets', repeat: 'daily', day: 0, time: '09:00' });
  is('washing tonight', { kind: 'reminder', title: 'Washing', day: 0, time: '20:00' });
  is('meet Mia at 5', { kind: 'reminder', title: 'Meet Mia', day: 0, time: '17:00' });
  is('meet Mia at 9', { kind: 'reminder', day: 1, time: '09:00' });
  is('email tutor in 3 days', { kind: 'reminder', title: 'Email tutor', day: 3 });
  is('dentist 2 feb 11.15am', { kind: 'reminder', title: 'Dentist', day: 20, time: '11:15' });
});

test('things to do about work or money are reminders, not the thing itself', () => {
  is('print essay tomorrow', { kind: 'reminder', title: 'Print essay', day: 1 });
  is('finish essay by friday', { kind: 'reminder', title: 'Finish essay', day: 2 });
  is('revise for exam tomorrow', { kind: 'reminder', title: 'Revise for exam', day: 1 });
  is('give Sam £10 on friday', { kind: 'reminder', title: 'Give Sam £10', day: 2, amount: 10, also: ['spend', 'afford'] });
  is('pay Jay £15', { kind: 'reminder', title: 'Pay Jay £15', amount: 15 });
  is('write 500 words tomorrow', { kind: 'reminder', title: 'Write 500 words', day: 1 });
});

test('words that only look like days, months or times', () => {
  is('buy sun cream', { kind: 'reminder', title: 'Buy sun cream', day: null });
  is('may need new bag', { kind: 'reminder', title: 'May need new bag', day: null });
  is('read chapter 5', { kind: 'reminder', title: 'Read chapter 5', day: null, time: undefined });
  is('read pages 10-20', { kind: 'reminder', title: 'Read pages 10-20', day: null });
  is('march against fees', { kind: 'reminder', title: 'March against fees', day: null });
  is('buy 2nd hand desk', { kind: 'reminder', day: null, title: 'Buy 2nd hand desk' });
  is('read the news about canals', { moduleId: undefined });
});

test('one tap says it’s something else', () => {
  assert.deepEqual([parseQuick('give Sam £10', NOW, MODS, 'spend')].map((x) => [x.kind, x.title, x.amount, x.also])[0], ['spend', 'Give Sam', 10, ['afford', 'reminder']]);
  assert.equal(parseQuick('£6 lunch', NOW, MODS, 'reminder').title, '£6 lunch');
  assert.equal(parseQuick('print essay friday', NOW, MODS, 'coursework').day, 2);
  assert.equal(parseQuick('buy milk', NOW, MODS, 'spend').kind, 'reminder'); // nothing to spend
});

test('days: names, dates and years', () => {
  is('x wednesday', { day: 0 });
  is('x tue', { day: 6 });
  is('x next wed', { day: 7 });
  is('x next tuesday', { day: 6 });
  is('x 12 jan', { day: 364 });
  is('x jan 20th', { day: 7 });
  is('x 14/1/27', { day: 1 });
  is('x day after tomorrow', { day: 2, title: 'X' });
  is('x in a week', { day: 7 });
});

test('nonsense dates and amounts are left as words, and an empty box is nothing', () => {
  is('x 31 feb', { day: null });
  is('x 45/13', { day: null });
  assert.equal(q('   '), null);
  is('£0 lunch', { kind: 'reminder' });
});

test('a module only when it’s clear which one', () => {
  is('psychology essay due friday', { moduleId: undefined });
  is('cognitive essay due friday', { moduleId: 'cog' });
  is('law essay due friday', { moduleId: 'law' });
});

test('every line comes back quickly and with something sensible, whatever is typed', () => {
  const bits = ['£', '5', 'due', 'fri', 'jan', '12', ':', '/', 'pm', 'essay', 'words', '20.5', 'every', 'at', 'the', '🎓', "don't", '99999999', 'balance', '(', '[', '\\', 'k', 'p'];
  let seed = 7;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const t0 = Date.now();
  for (let i = 0; i < 20000; i++) {
    const text = Array.from({ length: 1 + Math.floor(r() * 8) }, () => bits[Math.floor(r() * bits.length)]).join(r() < 0.8 ? ' ' : '');
    const got = q(text);
    assert.ok(got, text);
    assert.ok(got.day === null || (Number.isInteger(got.day) && got.day >= -1 && got.day < 3000), `${text}: day ${got.day}`);
    if (got.time) assert.match(got.time, /^([01]\d|2[0-3]):[0-5]\d$/, text);
    if (['spend', 'afford'].includes(got.kind)) assert.ok(got.amount > 0, text);
    if (got.kind === 'balance') assert.ok(got.amount >= 0, text);
  }
  assert.ok(Date.now() - t0 < 8000);
});
