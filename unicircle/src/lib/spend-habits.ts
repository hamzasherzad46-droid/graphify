/**
 * What the spending already says about someone: the things they buy again and again (one tap to add),
 * a bill that keeps going out and isn't counted yet, and what food really costs them a week.
 *
 * Pure, with type-only imports, so the tests can run it directly.
 */
import type { FlowEvery, Money, Spend, SpendCategory } from '@/data/types';
import { dayNo, ymdOf } from './safe-spend.ts';

const DAY = 86_400_000;
const name = (x: Spend) => (x.note || '').trim();

export interface Usual {
  key: string;
  amount: number;
  category: SpendCategory;
  note?: string;
}

/** The things bought most often lately, the likeliest at this time of day first. */
export function usualSpends(m: Money, now: Date, n = 3): Usual[] {
  const groups = new Map<string, { u: Usual; score: number; count: number; last: number }>();
  const hour = now.getHours() + now.getMinutes() / 60;
  for (const x of m.spends) {
    const at = new Date(x.at);
    const age = (now.getTime() - at.getTime()) / DAY;
    if (age < 0 || age > 60 || x.amount <= 0 || x.amount > 60 || (!name(x) && x.category === 'Other')) continue;
    const key = `${x.amount}|${x.category === 'Food shop'}|${name(x).toLowerCase()}`;
    const g = groups.get(key) ?? { u: { key, amount: x.amount, category: x.category, note: name(x) || undefined }, score: 0, count: 0, last: 0 };
    const apart = Math.abs(at.getHours() + at.getMinutes() / 60 - hour);
    g.count++;
    g.last = Math.max(g.last, at.getTime());
    g.score += (Math.min(apart, 24 - apart) <= 2.5 ? 2 : 1) * (age <= 21 ? 1 : 0.5);
    groups.set(key, g);
  }
  return [...groups.values()]
    .filter((g) => g.count >= 2)
    .sort((a, b) => b.score - a.score || b.last - a.last)
    .slice(0, n)
    .map((g) => g.u);
}

export interface FoundBill {
  key: string;
  label: string;
  amount: number;
  every: FlowEvery;
  /** The next day it should go out (YYYY-MM-DD). */
  next: string;
}

/** Something paid at the same price every week or month that isn't one of the bills yet. */
export function likelyBill(m: Money, now: Date): FoundBill | null {
  const today = dayNo(now);
  const by = new Map<string, Spend[]>();
  for (const x of m.spends) if (name(x) && x.category !== 'Food shop' && x.amount >= 2 && new Date(x.at) <= now) by.set(name(x).toLowerCase(), [...(by.get(name(x).toLowerCase()) || []), x]);
  const found: (FoundBill & { yearly: number })[] = [];
  for (const [key, list] of by) {
    if ((m.flows || []).some((f) => f.kind === 'out' && (f.label.trim().toLowerCase() === key || key.includes(f.label.trim().toLowerCase()) || f.label.toLowerCase().includes(key)))) continue;
    const xs = [...list].sort((a, b) => a.at.localeCompare(b.at));
    const last = xs[xs.length - 1];
    const lastDay = dayNo(new Date(last.at));
    // The latest payments, as long as each is the same price as the last one.
    const days: number[] = [];
    for (let i = xs.length - 1; i >= 0 && Math.abs(xs[i].amount - last.amount) <= Math.max(0.05, last.amount * 0.03); i--) days.unshift(dayNo(new Date(xs[i].at)));
    const gaps = days.slice(1).map((d, i) => d - days[i]);
    const all = (lo: number, hi: number, least: number) => gaps.length >= least && gaps.slice(-3).every((g) => g >= lo && g <= hi);
    const every: FlowEvery | null = all(28, 33, 1) ? 'month' : all(6, 8, 3) ? 'week' : null;
    if (!every || today - lastDay > (every === 'month' ? 35 : 9)) continue;
    let next: string;
    if (every === 'week') next = ymdOf(lastDay + 7 > today ? lastDay + 7 : today + 1);
    else {
      const d = new Date(last.at);
      const y = d.getFullYear();
      const month = d.getMonth() + 1;
      const end = new Date(y, month + 1, 0).getDate();
      const on = dayNo(new Date(y, month, Math.min(d.getDate(), end)));
      next = ymdOf(on > today ? on : today + 1);
    }
    found.push({ key, label: name(last), amount: last.amount, every, next, yearly: last.amount * (every === 'week' ? 52 : 12) });
  }
  const best = found.sort((a, b) => b.yearly - a.yearly)[0];
  if (!best) return null;
  const { yearly: _y, ...bill } = best;
  return bill;
}

/** What food shops really come to a week, when it's clearly not what the plan says (in whole pounds). */
export function foodLearned(m: Money, now: Date): { weekly: number; more: boolean } | null {
  const plan = m.foodWeekly;
  if (plan === undefined) return null;
  const today = dayNo(now);
  const shops = m.spends.filter((x) => x.category === 'Food shop').map((x) => ({ day: dayNo(new Date(x.at)), amount: x.amount }));
  const recent = shops.filter((x) => x.day <= today && x.day > today - 28);
  // Four weeks of it, spread out, or it's just one big shop.
  const weeks = new Set(recent.map((x) => Math.floor((today - x.day) / 7)));
  if (weeks.size < 3 || !shops.some((x) => x.day <= today - 21)) return null;
  const weekly = Math.round(recent.reduce((t, x) => t + x.amount, 0) / 4);
  const off = weekly - plan;
  return Math.abs(off) >= Math.max(5, plan * 0.2) ? { weekly, more: off > 0 } : null;
}

