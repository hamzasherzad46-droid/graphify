/** What spending says about someone, and when it's too little to say anything. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, flow, money } from './helpers.mjs';
import { foodLearned, likelyBill, usualSpends } from '../src/lib/spend-habits.ts';

const NOW = at('2027-02-10', 13);
const buy = (amount, note, ymd, h = 12, category = 'Other') => ({ id: Math.random() + '', amount, note, category, at: at(ymd, h).toISOString() });

test('usual buys: twice or more, and the likeliest for the time of day first', () => {
  const spends = [buy(3.2, 'Coffee', '2027-02-08', 9), buy(3.2, 'coffee', '2027-02-09', 9), buy(3.2, 'Coffee', '2027-02-03', 9), buy(6, 'Lunch', '2027-02-08', 13), buy(6, 'Lunch', '2027-02-09', 13), buy(45, 'Shoes', '2027-02-09')];
  assert.deepEqual(usualSpends(money({ spends }), NOW).map((u) => [u.amount, u.note]), [[6, 'Lunch'], [3.2, 'Coffee']]);
  assert.deepEqual(usualSpends(money({ spends }), at('2027-02-10', 9)).map((u) => u.note), ['Coffee', 'Lunch']);
  assert.deepEqual(usualSpends(money({}), NOW), []);
});

test('usual buys: old ones, and ones with no name, don’t count', () => {
  const spends = [buy(3, 'Bus', '2026-11-01'), buy(3, 'Bus', '2026-11-02'), buy(5, undefined, '2027-02-08'), buy(5, undefined, '2027-02-09')];
  assert.deepEqual(usualSpends(money({ spends }), NOW), []);
});

test('spots a monthly bill that isn’t in the plan', () => {
  const spends = [buy(10.99, 'Spotify', '2026-12-14'), buy(10.99, 'Spotify', '2027-01-14')];
  assert.deepEqual(likelyBill(money({ spends }), NOW), { key: 'spotify', label: 'Spotify', amount: 10.99, every: 'month', next: '2027-02-14' });
  assert.equal(likelyBill(money({ spends, flows: [flow('Spotify', 'out', 10.99, '2027-02-14', 'month')] }), NOW), null);
});

test('spots a weekly one after four times, not after two', () => {
  const week = ['2027-01-19', '2027-01-26', '2027-02-02', '2027-02-09'].map((d) => buy(5, 'Football', d));
  assert.deepEqual(likelyBill(money({ spends: week }), NOW), { key: 'football', label: 'Football', amount: 5, every: 'week', next: '2027-02-16' });
  assert.equal(likelyBill(money({ spends: week.slice(2) }), NOW), null);
});

test('not a bill: different prices, uneven days, stopped, or a food shop', () => {
  assert.equal(likelyBill(money({ spends: [buy(10, 'Cinema', '2026-12-14'), buy(14, 'Cinema', '2027-01-14')] }), NOW), null);
  assert.equal(likelyBill(money({ spends: [buy(10, 'Cinema', '2027-01-02'), buy(10, 'Cinema', '2027-01-14')] }), NOW), null);
  assert.equal(likelyBill(money({ spends: [buy(10, 'Gym', '2026-11-14'), buy(10, 'Gym', '2026-12-14')] }), NOW), null);
  assert.equal(likelyBill(money({ spends: [buy(40, 'Tesco', '2026-12-14', 12, 'Food shop'), buy(40, 'Tesco', '2027-01-14', 12, 'Food shop')] }), NOW), null);
});

test('a bill on the 31st lands on the last day of a short month', () => {
  const spends = [buy(20, 'Phone', '2026-12-31'), buy(20, 'Phone', '2027-01-31')];
  assert.equal(likelyBill(money({ spends }), NOW).next, '2027-02-28');
});

test('food: says when it really costs more, or less, than planned', () => {
  const shops = (n) => ['2027-01-15', '2027-01-22', '2027-01-29', '2027-02-05'].map((d) => buy(n, undefined, d, 12, 'Food shop'));
  assert.deepEqual(foodLearned(money({ foodWeekly: 30, spends: shops(42) }), NOW), { weekly: 42, more: true });
  assert.deepEqual(foodLearned(money({ foodWeekly: 50, spends: shops(30) }), NOW), { weekly: 30, more: false });
  assert.equal(foodLearned(money({ foodWeekly: 30, spends: shops(33) }), NOW), null);
  assert.equal(foodLearned(money({ foodWeekly: 30, spends: shops(42).slice(2) }), NOW), null);
});
