/**
 * Student money: names and icons for dated money, savings, months and pounds. The number itself
 * ("safe to spend today") is worked out in safe-spend.ts.
 */
import type { FlowEvery, HomeNation, Money, MoneyFlow, Spend, SpendCategory } from '@/data/types';
import { fmtDate } from './date';
import { dateOf, type Occurrence } from './safe-spend';

/**
 * What a spend was on. New ones are only 'Food shop' or 'Other': the plan needs to know about food
 * and nothing else. The rest are kept for spending added before.
 */
const CATS: Record<SpendCategory, { label: string; icon: string }> = {
  'Food shop': { label: 'Food shop', icon: 'basket-outline' },
  Other: { label: 'Something you bought', icon: 'card-outline' },
  'Eating out': { label: 'Eating out', icon: 'restaurant-outline' },
  Takeaway: { label: 'Takeaway', icon: 'fast-food-outline' },
  'Coffee & snacks': { label: 'Coffee', icon: 'cafe-outline' },
  'Going out': { label: 'Going out', icon: 'musical-notes-outline' },
  Travel: { label: 'Travel', icon: 'train-outline' },
  Shopping: { label: 'Shopping', icon: 'bag-handle-outline' },
};
export const catOf = (k: SpendCategory) => CATS[k] ?? CATS.Other;

interface FlowKind {
  label: string;
  icon: string;
  every: FlowEvery;
}
export const FLOW_KINDS: Record<MoneyFlow['kind'], FlowKind[]> = {
  in: [
    { label: 'Student loan', icon: 'school-outline', every: 'once' },
    { label: 'Wages', icon: 'briefcase-outline', every: 'month' },
    { label: 'Family', icon: 'people-outline', every: 'month' },
    { label: 'Bursary', icon: 'ribbon-outline', every: 'once' },
  ],
  out: [
    { label: 'Rent', icon: 'home-outline', every: 'month' },
    { label: 'Phone', icon: 'phone-portrait-outline', every: 'month' },
    { label: 'Energy', icon: 'flash-outline', every: 'month' },
    { label: 'Wi-Fi', icon: 'wifi-outline', every: 'month' },
    { label: 'Subscriptions', icon: 'tv-outline', every: 'month' },
    { label: 'Gym', icon: 'barbell-outline', every: 'month' },
    { label: 'Travel pass', icon: 'bus-outline', every: 'month' },
  ],
};
export const EVERY_LABEL: Record<FlowEvery, string> = {
  once: 'Just once',
  week: 'Every week',
  '2weeks': 'Every 2 weeks',
  '4weeks': 'Every 4 weeks',
  month: 'Every month',
  '3months': 'Every 3 months',
  year: 'Every year',
};
export const flowIcon = (f: Pick<MoneyFlow, 'kind' | 'label'>) => FLOW_KINDS[f.kind].find((x) => x.label === f.label)?.icon ?? (f.kind === 'in' ? 'cash-outline' : 'receipt-outline');

/** Mid-sentence: "your student loan", "your rent", or a name the student typed, as they typed it. */
export const yourFlow = (f: MoneyFlow) => {
  const known = [...FLOW_KINDS.in, ...FLOW_KINDS.out].some((x) => x.label === f.label);
  if (!known) return f.label;
  if (f.label === 'Family') return 'money from family';
  return `your ${f.label === 'Wi-Fi' ? f.label : f.label.toLowerCase()}`;
};
const many = (f: MoneyFlow) => f.label === 'Wages' || f.label === 'Subscriptions';
export const lands = (f: MoneyFlow) => (many(f) ? 'land' : 'lands');
export const isDue = (f: MoneyFlow) => (many(f) ? 'were due' : 'was due');
export const hasLanded = (f: MoneyFlow) => (many(f) ? 'Have' : 'Has');
/** "your student loan lands on Tue 12 Jan", without a date once it's late: we only know it's due. */
export const landsOn = (o: Occurrence) => `${yourFlow(o.flow)} ${lands(o.flow)}${o.late ? '' : ` on ${onDay(o.day)}`}`;
/** A day number as "Tue 12 Jan". */
export const onDay = (day: number) => fmtDate(dateOf(day));

const between = (spends: Spend[], from: Date, to: Date) => {
  const a = from.getTime();
  const b = to.getTime();
  return spends.filter((x) => {
    const t = new Date(x.at).getTime();
    return t >= a && t < b;
  });
};
const sum = (l: { amount: number }[]) => l.reduce((a, x) => a + x.amount, 0);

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

/** A month's food shops and everything else, biggest first, with what was in each. */
export function monthSplit(m: Money, start: Date): { key: string; icon: string; amount: number; items: Spend[] }[] {
  const all = between(m.spends, start, nextMonth(start)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return [
    { key: 'Food shops', icon: 'basket-outline', items: all.filter((x) => x.category === 'Food shop') },
    { key: 'Everything else', icon: 'card-outline', items: all.filter((x) => x.category !== 'Food shop') },
  ]
    .map((g) => ({ ...g, amount: sum(g.items) }))
    .filter((g) => g.items.length)
    .sort((a, b) => b.amount - a.amount);
}
