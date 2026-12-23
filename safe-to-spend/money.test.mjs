// Run with: node --test safe-to-spend/
import test from 'node:test';
import assert from 'node:assert/strict';
import './money.js';
const M = globalThis.Money;
const D = M.toDay;
let id = 0;
const it = (dir, name, amt, date, rep = 'once', more = {}) => ({ id: 'i' + ++id, dir, name, amt, date, rep, ...more });
const st = (amt, items = [], more = {}) => ({ bal: { amt, date: '' }, food: 0, cushion: 0, term: '', items, log: [], done: {}, ...more });
const MON = D('2027-01-04'); // a Monday

test('nothing but a balance: spread evenly over ten weeks', () => {
  assert.equal(M.weekday(MON), 0);
  const r = M.work(st(70000), MON);
  assert.equal(r.N, 70);
  assert.equal(r.safe, 1000);
});

test('money must last through the day the loan lands, not just until it', () => {
  // £100, loan in 9 days: ten days to cover including the landing day
  const r = M.work(st(10000, [it('in', 'Loan', 500000, '2027-01-13')]), MON);
  assert.equal(r.safe, 1000);
  assert.equal(M.toIso(MON + r.pinch), '2027-01-13');
});

test('payday this week does not help if rent then leaves you short before the next one', () => {
  const r = M.work(st(100000, [it('in', 'Pay', 10000, '2027-01-06'), it('out', 'Rent', 95000, '2027-01-15'), it('in', 'Loan', 200000, '2027-01-20')]), MON);
  assert.equal(M.toIso(MON + r.pinch), '2027-01-20');
  assert.equal(r.safe, Math.floor(15000 / 17)); // £150 left after rent, 17 days to cover
});

test('rent leaving the same day the loan lands needs covering first', () => {
  const r = M.work(st(30000, [it('in', 'Loan', 200000, '2027-01-13'), it('out', 'Rent', 45000, '2027-01-13')]), MON);
  assert.equal(r.safe, 0);
  assert.equal(r.short, 15000);
  assert.equal(M.toIso(MON + r.broke), '2027-01-13');
});

test('food is kept back for every day, week 10 included', () => {
  const r = M.work(st(70000, [], { food: 3500 }), MON);
  assert.equal(r.safe, 500); // £10 a day less £5 food
  assert.ok(Math.abs(r.free[69] - 35000) < 1e-6);
});

test('a logged food shop comes out of the food money, not the daily number', () => {
  const s = st(70000, [], { food: 3500 });
  const before = M.work(s, MON).safe;
  s.log = [{ date: '2027-01-04', kind: 'food', amt: 3000 }];
  const r = M.work(s, MON);
  assert.equal(r.safe, before);
  assert.equal(r.now, 67000);
  // next day the typed balance already includes the shop; this week needs only £5 more
  const next = M.work({ ...s, bal: { amt: 67000 } }, MON + 1);
  assert.ok(Math.abs(67000 - next.free[5] - 500) < 1e-6);
});

test('a midweek food shop covers the rest of the week before it touches the daily number', () => {
  const s = st(70000, [], { food: 3500 }), wed = MON + 2; // £25 of food needed, Wed to Sun
  const before = M.work(s, wed).safe;
  s.log = [{ date: M.toIso(wed), kind: 'food', amt: 2000 }];
  assert.equal(M.work(s, wed).safe, before);
  assert.ok(Math.abs(70000 - 2000 - M.work(s, wed).free[4] - 500) < 1e-6);
});

test('weekend money is counted from Monday, and never twice', () => {
  const pay = it('in', 'Pay', 10000, '2027-01-09'); // Saturday
  const r = M.work(st(5000, [pay]), MON);
  assert.equal(r.lands.findIndex((l) => l.length), 7); // Mon 11th
  // On the Sunday it might already be in the balance: ask, and until told otherwise don't add it
  const sun = D('2027-01-10');
  const s = st(15000, [pay]);
  assert.equal(M.unsure(s, sun).length, 1);
  assert.equal(M.work(s, sun).lands.flat().length, 0);
  s.done[pay.id + '@' + D('2027-01-09')] = false;
  assert.equal(M.work(s, sun).lands.flat().length, 1);
});

test('a bill dated today counts as still to leave until told otherwise', () => {
  const rent = it('out', 'Rent', 40000, '2027-01-04', 'month');
  const s = st(50000, [rent]);
  assert.equal(M.work(s, MON).bills[0].length, 1);
  s.done[rent.id + '@' + MON] = true;
  assert.equal(M.work(s, MON).bills[0].length, 0);
});

test('repeating dates: month ends, fortnights, end dates', () => {
  const iso = (i, a, b) => M.dates(i, D(a), D(b)).map(M.toIso);
  assert.deepEqual(iso(it('out', 'x', 1, '2027-01-31', 'month'), '2027-01-01', '2027-04-30'),
    ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.deepEqual(iso(it('in', 'x', 1, '2026-12-25', 'fortnight'), '2027-01-01', '2027-02-01'), ['2027-01-08', '2027-01-22']);
  assert.deepEqual(iso(it('out', 'x', 1, '2027-01-05', 'week', { end: '2027-01-15' }), '2027-01-01', '2027-02-01'), ['2027-01-05', '2027-01-12']);
});

test('looks past ten weeks when a dated loan or rent instalment is further off', () => {
  const r = M.work(st(100000, [it('in', 'Loan', 150000, '2027-04-26')]), MON);
  assert.equal(M.toIso(r.end), '2027-04-26');
  assert.equal(r.safe, Math.floor(100000 / 113));
});

test('cushion is never touched', () => {
  assert.equal(M.work(st(75000, [], { cushion: 5000 }), MON).safe, 1000);
});

test('the promise holds: spend the number every day and never run dry (2,000 random students)', () => {
  let x = 7;
  const rnd = (n) => (x = (x * 48271) % 2147483647) % n;
  const reps = ['once', 'week', 'fortnight', 'fourweek', 'month'];
  let positive = 0;
  for (let k = 0; k < 2000; k++) {
    const today = MON + rnd(300);
    const items = Array.from({ length: rnd(7) }, () =>
      it(rnd(2) ? 'in' : 'out', 'x', 500 + rnd(90000), M.toIso(today + rnd(90) - 20), reps[rnd(5)]));
    const s = st(rnd(300000), items, { food: rnd(6000) });
    const r = M.work(s, today);
    if (r.broke >= 0) { assert.equal(r.safe, 0); continue; }
    positive++;
    for (let t = 0; t < r.N; t++) assert.ok(r.free[t] - r.safe * (t + 1) >= -1e-3, 'ran dry');
    // and 1p a day more would break it
    assert.ok(r.free.some((f, t) => f - (r.safe + 1) * (t + 1) < 1e-3), 'number too cautious');
    // spending exactly today's number leaves at least the same number tomorrow
    assert.ok(r.tomorrow(r.safe).rate >= r.safe);
  }
  assert.ok(positive > 300);
});
