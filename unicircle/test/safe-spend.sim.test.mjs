/**
 * Made-up students, each lived out day by day by a separate, deliberately simple simulation.
 * Spending the number every day must never leave a day short, and spending a little more must.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/lib/safe-spend.ts';
import { at, check, day, flow, money, near, spend } from './helpers.mjs';

function rng(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const plus = (ymd, n) => S.ymdOf(day(ymd) + n);
const EVERY = ['once', 'week', '2weeks', '4weeks', 'month'];
function student(r) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const start = plus('2026-09-01', int(0, 300));
  const flows = [flow('loan', 'in', int(500, 3500), plus(start, int(1, 110)))];
  if (r() < 0.4) flows.push(flow('loan2', 'in', int(500, 3500), plus(start, int(111, 200))));
  if (r() < 0.5) flows.push(flow('job', 'in', int(30, 200), plus(start, int(1, 14)), EVERY[int(1, 4)]));
  if (r() < 0.8) flows.push(flow('rent', 'out', int(80, 700), plus(start, int(0, 31)), EVERY[int(0, 4)]));
  for (let i = int(0, 3); i > 0; i--) flows.push(flow(`bill${i}`, 'out', int(5, 60), plus(start, int(0, 40)), EVERY[int(0, 4)]));
  return { start, m: money({ checks: [check(int(0, 3000), start, 8)], flows, foodWeekly: r() < 0.85 ? int(15, 60) : 0, keep: r() < 0.2 ? int(10, 100) : 0, ...(r() < 0.2 ? { overdraft: 500, useOverdraft: true } : null) }) };
}
/** Lives it out: pays everything on its day, eats, spends `rate` a day to the end. The worst day's money. */
function live(m, start, end, rate, after) {
  let bal = m.checks[0].amount;
  let worst = Infinity;
  const floor = (m.keep || 0) - (m.useOverdraft ? m.overdraft : 0);
  for (let d = 0; d <= end + after; d++) {
    const date = plus(start, d);
    for (const f of m.flows) {
      if (!S.occurrences(f, day(date), day(date)).length) continue;
      if (f.kind === 'out') bal -= f.amount;
      else if (d > 0) bal += f.amount;
    }
    bal -= (m.foodWeekly || 0) / 7;
    if (d <= end) bal -= rate;
    worst = Math.min(worst, bal - floor);
  }
  return worst;
}

test('2,000 students: the number is safe, and it is the biggest safe one', () => {
  const r = rng(7);
  let ok = 0;
  let short = 0;
  for (let i = 0; i < 2000; i++) {
    const { start, m } = student(r);
    const p = S.safePlan(m, at(start));
    assert.ok(p.ready);
    const end = p.end - day(start);
    if (p.short) {
      short++;
      const worst = live(m, start, end, 0, 28);
      assert.ok(worst < 0, 'short really is short');
      near(-worst, p.short.amount, `student ${i}: by the right amount`);
      const saved = { ...m, checks: [{ ...m.checks[0], amount: m.checks[0].amount + p.short.amount + 0.01 }] };
      assert.equal(S.safePlan(saved, at(start)).short, null, 'and that amount fixes it');
    } else {
      ok++;
      assert.ok(live(m, start, end, p.allowance - 0.01, 28) >= -0.02, `student ${i}: safe`);
      assert.ok(live(m, start, end, p.allowance + 0.02, 28) < 0.02, `student ${i}: no more would be`);
      near(p.why.start + p.why.income - p.why.bills - p.why.food - p.why.keep + p.why.overdraft, p.why.spare, 'the sum adds up', 0.03);
      near(p.why.spare / p.why.days, p.allowance, 'to the number', 0.02);
      const weeks = S.weeksAhead(m, at(start));
      assert.ok(weeks.every((w) => w.covered), 'every week has food');
      const floor = (m.keep || 0) - (m.useOverdraft ? m.overdraft : 0);
      assert.ok(weeks.every((w) => w.low >= floor - 0.011), `student ${i}: and never dips below what must stay in`);
    }
  }
  assert.ok(ok > 400 && short > 200, `a fair mix (${ok} fine, ${short} short)`);
});

test('300 students who follow it: the number never falls, and they never run out', () => {
  const r = rng(42);
  let lived = 0;
  for (let i = 0; i < 700 && lived < 300; i++) {
    const { start, m: first } = student(r);
    // Only one-off paydays, so the plan has one fixed end to walk to.
    const m0 = { ...first, flows: first.flows.filter((f) => f.kind === 'out' || f.every === 'once') };
    const p0 = S.safePlan(m0, at(start));
    if (p0.short) continue;
    lived++;
    let m = m0;
    let last = p0.allowance;
    for (let d = 0; d <= Math.min(60, p0.end - day(start)); d++) {
      const today = plus(start, d);
      // Morning: money due today has landed, bills due today are held back.
      for (const o of S.position(m, at(today, 9)).late) m = { ...m, checks: S.markLanded(m, o.key, o.flow.amount) };
      const p = S.safePlan(m, at(today, 9));
      if (!p.ready) break;
      assert.equal(p.short, null, `student ${i} day ${d}: never short`);
      if (p.end !== p0.end) break; // the last payday came: a new plan
      assert.ok(p.allowance >= last - 0.03, `student ${i} day ${d}: ${p.allowance} after ${last}`);
      last = p.allowance;
      const eats = (m.foodWeekly || 0) / 7;
      m = { ...m, spends: [...m.spends, spend(p.left, today, 13), ...(eats ? [spend(eats, today, 14, 'Food shop')] : [])] };
      near(S.safePlan(m, at(today, 20)).left, 0, 'all used', 0.02);
    }
  }
  assert.ok(lived >= 200);
});
