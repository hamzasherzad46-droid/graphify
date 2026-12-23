/** Checks the "safe to spend today" maths on worked examples. Run with `npm test`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/lib/safe-spend.ts';
import { at, check, day, flow, iso, money, near, spend } from './helpers.mjs';

const NOW = '2026-12-23';

test('nothing to go on: says what is missing', () => {
  assert.deepEqual(S.safePlan(money(), at(NOW)), { ready: false, missing: 'balance' });
  assert.deepEqual(S.safePlan(money({ checks: [check(500, NOW)] }), at(NOW)), { ready: false, missing: 'end' });
  // Money that isn't certain can't be what the plan relies on.
  assert.equal(S.safePlan(money({ checks: [check(500, NOW)], flows: [flow('gig', 'in', 90, '2027-01-02', 'once', { maybe: true })] }), at(NOW)).missing, 'end');
});

test('no money coming in yet: bills are listed, without guessing what they leave', () => {
  const list = S.comingUp(money({ checks: [check(500, NOW)], flows: [flow('rent', 'out', 200, '2027-01-01')] }), at(NOW));
  assert.equal(list.length, 1);
  assert.equal(list[0].leaves, null);
});

test('simple case: balance, less rent and food, shared over the days to the loan', () => {
  // 23 Dec to 11 Jan is 20 days. 600 - 200 rent - 20 days of food at £5 = 300, so £15 a day.
  const m = money({ checks: [check(600, NOW)], foodWeekly: 35, flows: [flow('loan', 'in', 3000, '2027-01-12'), flow('rent', 'out', 200, '2027-01-01')] });
  const p = S.safePlan(m, at(NOW));
  near(p.allowance, 15);
  near(p.left, 15);
  assert.equal(p.pinch.day, day('2027-01-11'));
  assert.equal(p.pinch.before.flow.id, 'loan');
  assert.equal(p.why.days, 20);
  near(p.why.start + p.why.income - p.why.bills - p.why.food - p.why.keep + p.why.overdraft, p.why.spare, 'the sum adds up');
  near(p.why.spare / p.why.days, p.allowance, 'and gives the number');
});

test('rent just after payday that the pay will not cover is held back now', () => {
  // Naive: 300 / 5 days = £60 a day. But rent of 500 lands two days after 400 of pay.
  const m = money({ checks: [check(300, NOW)], flows: [flow('pay', 'in', 400, '2026-12-28'), flow('rent', 'out', 500, '2026-12-30')] });
  const p = S.safePlan(m, at(NOW));
  near(p.allowance, 200 / 5);
  assert.equal(p.pinch.bill.flow.id, 'rent');
});

test('wages that do not cover the month show up, even with money in the bank today', () => {
  const m = money({ checks: [check(400, NOW)], foodWeekly: 35, flows: [flow('job', 'in', 80, '2026-12-26', 'week'), flow('rent', 'out', 520, '2027-01-01', 'month')] });
  const p = S.safePlan(m, at(NOW));
  assert.ok(p.short, 'short');
  assert.ok(p.short.day >= day('2027-01-01'));
  assert.equal(p.left, 0);
});

test('a tight spot before the next rent sets the number, not the average', () => {
  // Rent on 30 Dec leaves 40 to last 8 days, although a big loan comes later.
  const m = money({ checks: [check(440, NOW)], flows: [flow('rent', 'out', 400, '2026-12-30'), flow('job', 'in', 300, '2027-01-02'), flow('loan', 'in', 3000, '2027-01-20')] });
  const p = S.safePlan(m, at(NOW));
  near(p.allowance, 40 / 10); // to 1 Jan, the day before the job pays
  assert.equal(p.pinch.day, day('2027-01-01'));
});

test('spending today comes off today; a food shop does not', () => {
  const base = { checks: [check(600, NOW)], foodWeekly: 35, flows: [flow('loan', 'in', 3000, '2027-01-12'), flow('rent', 'out', 200, '2027-01-01')] };
  const a = S.safePlan(money({ ...base, spends: [spend(4, NOW, 10)] }), at(NOW, 12));
  near(a.allowance, 15, 'the day’s amount stays put');
  near(a.left, 11);
  const f = S.safePlan(money({ ...base, spends: [spend(35, NOW, 10, 'Food shop')] }), at(NOW, 12));
  near(f.left, 15, 'food money pays for the food shop');
  const over = S.safePlan(money({ ...base, spends: [spend(34, NOW, 10)] }), at(NOW, 12));
  assert.equal(over.left, 0);
  near(over.over, 19);
  near(over.tomorrow, (300 - 34) / 19, 'tomorrow shares out what is left');
});

test('food shops: covered for the week, never longer', () => {
  const base = { checks: [check(300, NOW)], foodWeekly: 35 };
  near(S.foodInHand(money({ ...base, spends: [spend(35, NOW, 9, 'Food shop')] }), at(NOW, 12)), 7);
  near(S.foodInHand(money({ ...base, spends: [spend(35, '2026-12-20', 9, 'Food shop')] }), at(NOW, 12)), 4);
  near(S.foodInHand(money({ ...base, spends: [spend(200, NOW, 9, 'Food shop')] }), at(NOW, 12)), 7, 'a huge shop still only counts for a week');
  near(S.foodInHand(money({ ...base, spends: [spend(10, NOW, 9, 'Food shop')] }), at(NOW, 12)), 2);
  near(S.foodInHand(money({ ...base, spends: [spend(10, NOW, 9, 'Takeaway')] }), at(NOW, 12)), 0);
});

test('short: says how much, by when, and what would fix it', () => {
  const m = money({ checks: [check(100, NOW)], foodWeekly: 42, overdraft: 500, flows: [flow('loan', 'in', 3000, '2027-01-12')] });
  const p = S.safePlan(m, at(NOW)); // 20 days of food at £6 = 120
  assert.equal(p.left, 0);
  near(p.short.amount, 20);
  assert.equal(p.short.day, day('2027-01-08'), 'day 17 is the first one without food money');
  assert.equal(p.short.by, day('2027-01-11'));
  assert.equal(p.short.foodThatWorks, 35);
  assert.equal(p.short.overdraftCovers, true);
  assert.equal(p.short.next.flow.id, 'loan');
  const fixed = S.safePlan({ ...m, foodWeekly: 35 }, at(NOW));
  assert.equal(fixed.short, null, 'the suggested food amount really does work');
  assert.equal(S.safePlan({ ...m, useOverdraft: true }, at(NOW)).short, null, 'so does the overdraft');
});

test('overdrawn: nothing to spend, unless the overdraft counts', () => {
  const m = money({ checks: [check(-200, NOW)], overdraft: 500, flows: [flow('loan', 'in', 3000, '2027-01-12')] });
  assert.ok(S.safePlan(m, at(NOW)).short);
  near(S.safePlan({ ...m, useOverdraft: true }, at(NOW)).allowance, 300 / 20);
  near(S.safePlan({ ...m, useOverdraft: true, keep: 100 }, at(NOW)).allowance, 200 / 20, 'keep is on top');
});

test('no payday: lasts until the chosen day', () => {
  const m = money({ checks: [check(310, NOW)], lastUntil: '2027-01-22' });
  near(S.safePlan(m, at(NOW)).allowance, 10);
});

test('payday comes and goes: money counts only once it has landed', () => {
  const m = money({ checks: [check(30, '2027-01-11')], flows: [flow('loan', 'in', 3000, '2027-01-12'), flow('loan2', 'in', 3000, '2027-04-20'), flow('rent', 'out', 1500, '2027-01-20')] });
  const now = at('2027-01-12');
  const pos = S.position(m, now);
  assert.equal(pos.late.length, 1);
  near(pos.balance, 30, 'not added by itself');
  const before = S.safePlan(m, now);
  assert.ok(before.allowance <= 15.01, 'plans to wait a couple of days for it');
  assert.equal(before.short, null, 'one late day is no crisis');
  const landed = { ...m, checks: S.markLanded(m, 'loan:2027-01-12', 3000) };
  near(S.position(landed, now).balance, 3030);
  assert.equal(S.position(landed, now).late.length, 0);
  near(S.safePlan(landed, now).allowance, 1530 / 98);
  // More than a week late: not counted any more, so the rent can't be paid.
  assert.ok(S.safePlan(m, at('2027-01-20')).short);
  // "It's not coming" stops it being asked about, and adds nothing.
  const never = { ...m, checks: S.markLanded(m, 'loan:2027-01-12', 0) };
  assert.equal(S.position(never, now).late.length, 0);
  near(S.position(never, now).balance, 30);
});

test('payday morning with nothing left: waiting, not short', () => {
  // Someone who spent exactly the number every day wakes up on payday with £0.
  const m = money({ checks: [check(0, '2027-01-12', 8)], foodWeekly: 35, flows: [flow('loan', 'in', 3000, '2027-01-12'), flow('loan2', 'in', 3000, '2027-04-20'), flow('rent', 'out', 500, '2027-01-20')] });
  const p = S.safePlan(m, at('2027-01-12'));
  assert.equal(p.left, 0);
  assert.equal(p.short.waiting.key, 'loan:2027-01-12');
  assert.equal(p.short.waiting.late, true);
  // A loan that won't fix it, or one more than a week late, is a real shortfall.
  const small = { ...m, flows: [flow('loan', 'in', 300, '2027-01-12'), ...m.flows.slice(1)] };
  assert.equal(S.safePlan(small, at('2027-01-12')).short.waiting, undefined);
  assert.equal(S.safePlan(m, at('2027-01-20')).short.waiting, undefined);
});

test('bills: held on the day, gone the day after', () => {
  const m = money({ checks: [check(500, '2026-12-30')], flows: [flow('rent', 'out', 200, '2027-01-01'), flow('loan', 'in', 900, '2027-01-12')] });
  assert.equal(S.position(m, at('2026-12-31')).balance, 500);
  const on = S.position(m, at('2027-01-01'));
  assert.equal(on.balance, 500);
  assert.equal(on.held.length, 1);
  const after = S.position(m, at('2027-01-02'));
  assert.equal(after.balance, 300);
  assert.equal(after.held.length, 0);
  near(S.safePlan(m, at('2027-01-01')).why.spare, 300);
  near(S.safePlan(m, at('2027-01-02')).why.spare, 300);
});

test('a new balance works out by itself whether the rent has gone', () => {
  const m = money({ checks: [check(700, '2026-12-30')], foodWeekly: 35, flows: [flow('rent', 'out', 450, '2027-01-01'), flow('loan', 'in', 2000, '2027-01-12')] });
  const now = at('2027-01-01', 11);
  assert.deepEqual(S.guessGone(m, now, 232), ['rent:2027-01-01'], 'about £450 less: gone');
  assert.deepEqual(S.guessGone(m, now, 681), [], 'hardly changed: still to come');
  const gone = { ...m, checks: [S.makeCheck(m, now, 232, ['rent:2027-01-01'], 'c2'), ...m.checks] };
  near(S.safePlan(gone, now).why.bills, 0, 'not taken off twice');
  near(gone.checks[0].out, 18, 'the other £18 was spending');
  const waiting = { ...m, checks: [S.makeCheck(m, now, 681, [], 'c2'), ...m.checks] };
  near(S.safePlan(waiting, now).why.bills, 450, 'still held back');
});

test('a balance spots a loan that landed early, and rent still to clear after a weekend', () => {
  const m = money({ checks: [check(60, '2027-01-08')], flows: [flow('loan', 'in', 2000, '2027-01-12'), flow('rent', 'out', 40, '2027-01-10', 'month'), flow('loan2', 'in', 2000, '2027-04-20')] });
  const now = at('2027-01-11');
  assert.deepEqual(S.guessGone(m, now, 2050), ['loan:2027-01-12'], 'the loan is in, the rent has not gone');
  const c = S.makeCheck(m, now, 2050, ['loan:2027-01-12'], 'c2');
  assert.deepEqual(c.pending, ['rent:2027-01-10']);
  const after = { ...m, checks: [c, ...m.checks] };
  const p = S.safePlan(after, now);
  near(p.why.start, 2050);
  near(p.why.income, 0, 'the loan is not counted a second time');
  assert.equal(S.position(after, at('2027-01-13')).late.length, 0, 'nor asked about when its day comes');
  near(S.position(after, at('2027-01-12')).balance, 2010, 'the held rent goes the next day');
});

test('typing the balance twice in a day shows what was spent today', () => {
  const m0 = money({ checks: [check(600, '2026-12-22'), ], flows: [flow('loan', 'in', 3000, '2027-01-12')] });
  const m1 = { ...m0, checks: [S.makeCheck(m0, at(NOW, 8), 580, [], 'c1'), ...m0.checks] };
  near(S.spentToday(m1, at(NOW, 9)), 0, 'before this morning is unknown, so not blamed on today');
  const m2 = { ...m1, spends: [spend(5, NOW, 10)] };
  const m3 = { ...m2, checks: [S.makeCheck(m2, at(NOW, 15), 560, [], 'c2'), ...m2.checks] };
  near(S.spentToday(m3, at(NOW, 16)), 20, 'the added £5 is part of the £20, not on top');
  near(S.safePlan(m3, at(NOW, 16)).allowance, 580 / 20);
  const food = { ...m2, checks: [S.makeCheck(m2, at(NOW, 15), 560, [], 'c2', 15), ...m2.checks] };
  near(S.spentToday(food, at(NOW, 16)), 5, 'the food part does not count');
});

test('changing or deleting a bill does not undo what it already took', () => {
  const m = money({ checks: [check(500, '2026-12-23')], flows: [flow('gym', 'out', 20, '2026-12-25', 'week'), flow('loan', 'in', 900, '2027-01-12')] });
  const now = at('2027-01-02');
  assert.equal(S.position(m, now).balance, 460);
  const checks = S.freezePast(m, 'gym', now);
  assert.equal(S.position({ ...m, checks }, now).balance, 460, 'not taken twice');
  assert.equal(S.position({ ...m, checks, flows: m.flows.filter((f) => f.id !== 'gym') }, now).balance, 460);
});

test('savings leave the account, and come back', () => {
  const m = money({ checks: [check(500, NOW)], saves: [{ id: 'a', amount: 50, at: iso(NOW, 10) }, { id: 'b', amount: -20, at: iso(NOW, 11) }] });
  assert.equal(S.position(m, at(NOW, 12)).balance, 470);
});

test('dates: month ends, leap years and clock changes', () => {
  const days = (f, a, b) => S.occurrences(f, day(a), day(b)).map((o) => S.ymdOf(o.day));
  assert.deepEqual(days(flow('r', 'out', 1, '2027-01-31', 'month'), '2027-01-01', '2027-05-31'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  assert.deepEqual(days(flow('r', 'out', 1, '2028-02-29', 'year'), '2028-01-01', '2030-12-31'), ['2028-02-29', '2029-02-28', '2030-02-28']);
  assert.deepEqual(days(flow('r', 'out', 1, '2027-03-22', 'week'), '2027-03-23', '2027-04-06'), ['2027-03-29', '2027-04-05']);
  assert.deepEqual(days(flow('r', 'out', 1, '2026-12-25', '4weeks'), '2027-01-01', '2027-03-01'), ['2027-01-22', '2027-02-19']);
  assert.deepEqual(days(flow('r', 'out', 1, '2026-12-25', '3months'), '2026-12-25', '2027-07-01'), ['2026-12-25', '2027-03-25', '2027-06-25']);
  // The clocks go forward on 28 March 2027: late at night is still the right day.
  assert.equal(S.dayNo(at('2027-03-28', 23, 30)) - S.dayNo(at('2027-03-27', 0, 5)), 1);
  assert.equal(S.dateOf(day('2027-03-28')).getDate(), 28);
});

test('can I afford it: yes, tight, no, and wait', () => {
  const m = money({ checks: [check(600, NOW)], foodWeekly: 35, flows: [flow('loan', 'in', 3000, '2027-01-12'), flow('rent', 'out', 200, '2027-01-01')] });
  const now = at(NOW);
  assert.equal(S.canAfford(m, now, 15).answer, 'yes');
  const t = S.canAfford(m, now, 100);
  assert.equal(t.answer, 'tight');
  near(t.then, 200 / 19);
  assert.equal(t.wait.flow.id, 'loan');
  const no = S.canAfford(m, now, 301);
  assert.equal(no.answer, 'no');
  near(no.most, 300);
  assert.equal(no.outOn, day('2027-01-11'));
  assert.equal(S.canAfford(m, now, 300).answer, 'tight', 'to the pound');
  assert.equal(S.canAfford(m, now, 9000).wait, undefined, 'the loan does not cover everything');
});

test('real pace: from the balances, not from what was added', () => {
  const flows = [flow('loan', 'in', 3000, '2027-01-12'), flow('rent', 'out', 200, '2026-12-20')];
  let m = money({ checks: [check(700, '2026-12-13')], foodWeekly: 35, flows });
  m = { ...m, checks: [S.makeCheck(m, at(NOW, 8), 300, S.guessGone(m, at(NOW, 8), 300), 'c1'), ...m.checks] };
  const p = S.pace(m, at(NOW, 9));
  near(p.perDay, 20, 'rent is not counted as spending'); // 700 - 200 - 300 over 10 days
  assert.equal(p.outOn, day('2027-01-07'));
  assert.equal(S.pace({ ...m, checks: m.checks.slice(1) }, at(NOW, 9)), null, 'one balance is not enough');
});

test('shown number is always rounded down', () => {
  assert.equal(S.roundSafe(11.99), 11);
  assert.equal(S.roundSafe(12), 12);
  assert.equal(S.roundSafe(0.1 + 0.2 + 11.7), 12);
  assert.equal(S.roundSafe(0.649), 0.64);
  assert.equal(S.roundSafe(-3), 0);
});

test('week by week: food in week 10 is covered, and the tightest week shows', () => {
  const m = money({ checks: [check(1000, NOW)], foodWeekly: 35, flows: [flow('loan', 'in', 3000, '2027-03-10'), flow('rent', 'out', 300, '2027-02-20')] });
  const w = S.weeksAhead(m, at(NOW));
  assert.equal(w.length, 11);
  assert.equal(w[9].no, 10);
  assert.equal(w[9].from, day('2027-02-24'));
  assert.ok(w.every((x) => x.covered));
  assert.equal(w[10].to, day('2027-03-09'), 'ends the day before the loan');
  near(w[10].low, 0, 'which is the tightest', 0.5);
  assert.ok(w.every((x, i) => !i || x.low <= w[i - 1].low), 'and it runs down steadily to it');
  // £300 less: food runs out part way, and the weeks say which.
  const less = S.weeksAhead({ ...m, checks: [check(600, NOW)] }, at(NOW));
  const first = less.findIndex((x) => !x.covered);
  const p = S.safePlan({ ...m, checks: [check(600, NOW)] }, at(NOW));
  assert.ok(first > 0 && p.short.day >= less[first].from && p.short.day <= less[first].to);
  assert.deepEqual(S.weeksAhead(money(), at(NOW)), []);
  // "Coming up" says the same: living on the number, the rent leaves what it should.
  const rent = S.comingUp(m, at(NOW)).find((o) => o.flow.id === 'rent');
  near(rent.leaves, 1000 - 300 - 60 * 5 - 60 * (315 / 77), 'after the rent', 0.5);
});
