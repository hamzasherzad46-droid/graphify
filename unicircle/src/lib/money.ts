/**
 * Student money, kept simple: one weekly budget for everything except rent and bills, spending
 * logged against it, and a savings pot. The budget is either typed in, or worked out from what
 * comes in and the fixed costs. A Student Finance loan in England, Wales and Northern Ireland is
 * paid three times a year, so one payment has to last about four months.
 */
import type { Freq, HomeNation, Money, MoneyLine, Spend, SpendCategory } from '@/data/types';
import { addDays, startOfDay, weekday } from './date';

export const FREQ_LABEL: Record<Freq, string> = { week: 'a week', month: 'a month', term: 'a payment', year: 'a year' };

/** Spending categories, in the order they appear in the picker. Colours read on light and dark. */
export const SPEND_CATS: { key: SpendCategory; label: string; icon: string; color: string }[] = [
  { key: 'Food shop', label: 'Food shop', icon: 'cart-outline', color: '#2FA57D' },
  { key: 'Eating out', label: 'Eating out', icon: 'restaurant-outline', color: '#E08A2E' },
  { key: 'Takeaway', label: 'Takeaway', icon: 'fast-food-outline', color: '#E0566B' },
  { key: 'Coffee & snacks', label: 'Coffee', icon: 'cafe-outline', color: '#9B7BE0' },
  { key: 'Going out', label: 'Going out', icon: 'musical-notes-outline', color: '#4A6BFF' },
  { key: 'Travel', label: 'Travel', icon: 'train-outline', color: '#2BA3C4' },
  { key: 'Shopping', label: 'Shopping', icon: 'bag-handle-outline', color: '#D4A72C' },
  { key: 'Other', label: 'Other', icon: 'ellipsis-horizontal', color: '#8A91AD' },
];
const CAT = Object.fromEntries(SPEND_CATS.map((c) => [c.key, c])) as Record<SpendCategory, (typeof SPEND_CATS)[number]>;
export const catOf = (k: SpendCategory) => CAT[k] ?? CAT.Other;

const PER_MONTH: Record<Freq, number> = { week: 52 / 12, month: 1, term: 3 / 12, year: 1 / 12 };
export const monthly = (l: Pick<MoneyLine, 'amount' | 'freq'>) => l.amount * PER_MONTH[l.freq];
/** A monthly amount expressed in another frequency. */
export const fromMonthly = (perMonth: number, f: Freq) => perMonth / PER_MONTH[f];

/** Money in, fixed costs and what's left, all per month. */
export function budget(m: Pick<Money, 'lines' | 'saveMonthly'>) {
  const income = m.lines.filter((l) => l.kind === 'income').reduce((a, l) => a + monthly(l), 0);
  const costs = m.lines.filter((l) => l.kind === 'cost').reduce((a, l) => a + monthly(l), 0);
  const save = m.saveMonthly || 0;
  const left = income - costs - save;
  return { income, costs, save, left, leftWeekly: (left * 12) / 52 };
}

/** This week's budget, or undefined when none has been set. Never below zero. */
export function weeklyBudget(m: Money): number | undefined {
  if (m.weekly && m.weekly > 0) return m.weekly;
  if (m.lines.length) return Math.max(0, budget(m).leftWeekly);
  return undefined;
}

/** True when the worked-out budget has costs bigger than what comes in. */
export const budgetShort = (m: Money) => !m.weekly && m.lines.length > 0 && budget(m).left < 0;

/** Monday 00:00 of the week `d` falls in. */
export const weekStart = (d = new Date()) => addDays(startOfDay(d), -weekday(d));
export const weekKey = (d = new Date()) => {
  const w = weekStart(d);
  return `${w.getFullYear()}-${String(w.getMonth() + 1).padStart(2, '0')}-${String(w.getDate()).padStart(2, '0')}`;
};

const between = (spends: Spend[], from: Date, to: Date) => {
  const a = from.getTime();
  const b = to.getTime();
  return spends.filter((x) => {
    const t = new Date(x.at).getTime();
    return t >= a && t < b;
  });
};
export const spentThisWeek = (spends: Spend[], now = new Date()) => between(spends, weekStart(now), addDays(weekStart(now), 7));
const sum = (l: { amount: number }[]) => l.reduce((a, x) => a + x.amount, 0);

export type WeekStats = ReturnType<typeof weekStats>;

/** Everything the Money tab needs to know about this week. */
export function weekStats(m: Money, now = new Date()) {
  const limit = weeklyBudget(m);
  const list = spentThisWeek(m.spends, now);
  const spent = sum(list);
  const left = limit !== undefined ? limit - spent : undefined;
  const dayIdx = weekday(now);
  const daysLeft = 7 - dayIdx; // today included
  const perDay = left !== undefined ? Math.max(0, left) / daysLeft : undefined;
  const elapsed = (dayIdx + (now.getHours() + now.getMinutes() / 60) / 24) / 7;
  const totals = new Map<SpendCategory, number>();
  for (const x of list) totals.set(x.category, (totals.get(x.category) || 0) + x.amount);
  const byCat = [...totals.entries()].map(([key, amount]) => ({ key, amount })).sort((a, z) => z.amount - a.amount);
  return { limit, list, spent, left, dayIdx, daysLeft, perDay, elapsed, byCat };
}

/** Money left over from last week, offered once for the savings pot. */
export function leftoverOffer(m: Money, now = new Date()) {
  const limit = weeklyBudget(m);
  if (!limit) return null;
  const from = addDays(weekStart(now), -7);
  const last = between(m.spends, from, weekStart(now));
  if (!last.length) return null; // nothing logged: we can't tell what was really spent
  const left = Math.floor(limit - sum(last));
  const week = weekKey(from);
  if (left < 1 || m.sweptWeek === week) return null;
  return { amount: left, week };
}

/** Recent purchases worth one-tap repeating, e.g. "Coffee £3.20". Most frequent first. */
export function repeats(m: Money, max = 4) {
  const seen = new Map<string, { spend: Spend; count: number }>();
  for (const x of m.spends.slice(0, 60)) {
    const k = `${x.category}|${x.amount}|${x.note ?? ''}`;
    const hit = seen.get(k);
    if (hit) hit.count++;
    else seen.set(k, { spend: x, count: 1 });
  }
  return [...seen.values()]
    .sort((a, z) => z.count - a.count || z.spend.at.localeCompare(a.spend.at))
    .slice(0, max)
    .map((v) => v.spend);
}

export const savedTotal = (m: Money) => Math.max(0, sum(m.saves || []));
export const savedThisMonth = (m: Money, now = new Date()) =>
  sum((m.saves || []).filter((x) => {
    const d = new Date(x.at);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() && x.amount > 0;
  }));

/**
 * Student Finance in England, Wales and Northern Ireland pays at the start of each term:
 * roughly late September, January and April. Exact dates are in the student's own account.
 */
export function nextInstalment(now = new Date()): Date {
  const y = now.getFullYear();
  const dates = [new Date(y, 0, 12), new Date(y, 3, 20), new Date(y, 8, 25), new Date(y + 1, 0, 12)];
  return dates.find((d) => d > now)!;
}
/** SAAS in Scotland pays the living-cost loan monthly; the others pay three times a year. */
export const paysMonthly = (home?: HomeNation) => home === 'Scotland';

export const gbp = (n: number, pence = false) => {
  const neg = n < 0;
  const v = Math.abs(n);
  const s = v.toLocaleString('en-GB', { minimumFractionDigits: pence ? 2 : 0, maximumFractionDigits: pence ? 2 : 0 });
  return `${neg ? '−' : ''}£${s}`;
};
/** Pounds, with pence only when there are any: £12, £3.20. */
export const gbpp = (n: number) => gbp(n, Math.round(n * 100) % 100 !== 0);

// ---------------------------------------------------------------------------------------------
// Month by month

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const nextMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 1);

/** Spent in each of the last `n` months, oldest first, ending with this month. */
export function monthTotals(m: Money, now = new Date(), n = 6): { start: Date; total: number }[] {
  const first = new Date(now.getFullYear(), now.getMonth() - n + 1, 1);
  return Array.from({ length: n }, (_, i) => {
    const start = new Date(first.getFullYear(), first.getMonth() + i, 1);
    return { start, total: sum(between(m.spends, start, nextMonth(start))) };
  });
}

/** A month's spending by category, biggest first, with what was spent in each. */
export function monthByCategory(m: Money, start: Date): { key: SpendCategory; amount: number; items: Spend[] }[] {
  const by = new Map<SpendCategory, Spend[]>();
  for (const x of between(m.spends, start, nextMonth(start))) by.set(x.category, [...(by.get(x.category) || []), x]);
  return [...by.entries()]
    .map(([key, items]) => ({ key, amount: sum(items), items: items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) }))
    .sort((a, b) => b.amount - a.amount);
}
