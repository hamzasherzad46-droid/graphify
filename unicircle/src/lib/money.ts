/**
 * Student budget maths. Everything is converted to a monthly figure, then shown per week, month or term.
 * A Student Finance maintenance loan is paid in three instalments a year, so one "term" payment
 * has to last four months.
 */
import type { Freq, Money, MoneyLine, Spend, SpendCategory } from '@/data/types';
import { addDays, startOfDay, weekday } from './date';

export const FREQS: Freq[] = ['week', 'month', 'term', 'year'];
export const FREQ_LABEL: Record<Freq, string> = { week: 'a week', month: 'a month', term: 'a term', year: 'a year' };
export const SPEND_CATEGORIES: SpendCategory[] = ['Eating out', 'Going out', 'Takeaway', 'Shopping', 'Other'];
export const SPEND_ICON: Record<SpendCategory, string> = {
  'Eating out': 'restaurant-outline',
  'Going out': 'musical-notes-outline',
  Takeaway: 'fast-food-outline',
  Shopping: 'bag-handle-outline',
  Other: 'ellipsis-horizontal',
};

/** Suggested lines a student can add with one tap. */
export const INCOME_PRESETS = [
  { label: 'Student Finance', icon: 'school-outline', freq: 'term' as Freq },
  { label: 'Part-time job', icon: 'briefcase-outline', freq: 'week' as Freq },
  { label: 'Family', icon: 'people-outline', freq: 'month' as Freq },
  { label: 'Bursary or grant', icon: 'ribbon-outline', freq: 'year' as Freq },
];
export const COST_PRESETS = [
  { label: 'Rent', icon: 'home-outline', freq: 'week' as Freq },
  { label: 'Groceries', icon: 'cart-outline', freq: 'week' as Freq },
  { label: 'Bills', icon: 'flash-outline', freq: 'month' as Freq },
  { label: 'Travel', icon: 'bus-outline', freq: 'month' as Freq },
  { label: 'Phone', icon: 'phone-portrait-outline', freq: 'month' as Freq },
  { label: 'Course costs', icon: 'book-outline', freq: 'month' as Freq },
  { label: 'Subscriptions', icon: 'tv-outline', freq: 'month' as Freq },
  { label: 'Gym', icon: 'barbell-outline', freq: 'month' as Freq },
];

const PER_MONTH: Record<Freq, number> = { week: 52 / 12, month: 1, term: 3 / 12, year: 1 / 12 };
export const monthly = (l: Pick<MoneyLine, 'amount' | 'freq'>) => l.amount * PER_MONTH[l.freq];

export type Period = 'Week' | 'Month' | 'Term';
const FROM_MONTH: Record<Period, number> = { Week: 12 / 52, Month: 1, Term: 4 };
export const inPeriod = (perMonth: number, p: Period) => perMonth * FROM_MONTH[p];

export function budget(m: Money) {
  const income = m.lines.filter((l) => l.kind === 'income').reduce((a, l) => a + monthly(l), 0);
  const costs = m.lines.filter((l) => l.kind === 'cost').reduce((a, l) => a + monthly(l), 0);
  const save = m.saveMonthly;
  const left = income - costs - save; // per month, for eating out and going out
  return { income, costs, save, left, leftWeekly: (left * 12) / 52 };
}

/** Monday 00:00 of the current week. */
export const weekStart = (d = new Date()) => addDays(startOfDay(d), -weekday(d));

export function spentThisWeek(spends: Spend[]) {
  const from = weekStart().getTime();
  return spends.filter((x) => new Date(x.at).getTime() >= from);
}

/** Student Finance usually pays at the start of each term: roughly September, January and April. */
export function nextInstalment(now = new Date()): Date {
  const y = now.getFullYear();
  const dates = [new Date(y, 0, 12), new Date(y, 3, 20), new Date(y, 8, 25), new Date(y + 1, 0, 12)];
  return dates.find((d) => d > now)!;
}

export const gbp = (n: number, pence = false) => {
  const neg = n < 0;
  const v = Math.abs(n);
  const s = v.toLocaleString('en-GB', { minimumFractionDigits: pence ? 2 : 0, maximumFractionDigits: pence ? 2 : 0 });
  return `${neg ? '−' : ''}£${s}`;
};
