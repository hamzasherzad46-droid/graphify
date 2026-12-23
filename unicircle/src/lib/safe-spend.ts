/**
 * What can I safely spend today?
 *
 * One number: the most that can be spent every single day, starting today, so that on no day ahead
 * is there too little for a bill or for food. It isn't "balance divided by days to payday": that
 * misses rent going out two days after payday, or wages that never quite cover the month. Every day
 * up to the last payday we know about is checked, plus the four weeks after it (a loan that rent
 * swallows whole is no help), and the tightest one sets the number.
 *
 * Everything is worked out from what the bank last said, so nothing here changes stored data. When
 * something is unknown it leans the safe way: bills count as soon as they're due, and money coming
 * in counts only once it has landed.
 *
 * No imports but types, so the tests can run it directly (test/safe-spend.test.mjs).
 */
import type { BalanceCheck, Money, MoneyFlow } from '../data/types';

const DAY = 86_400_000;
/** How far ahead repeating pay (wages) is planned, and one-off money (loans). */
const ROLLING_DAYS = 91;
const ONE_OFF_DAYS = 300;
/** Bills and food must still be covered this long after the last payday we know about. */
const AFTER_DAYS = 28;
/** Late money: planned to land this many days from now, and not counted at all after a week. */
const LATE_LANDS_IN = 3;
const LATE_GIVE_UP = 7;
/** One food shop never counts for more than a week of food, however big. */
const SHOP_LASTS = 7;

// ---------------------------------------------------------------------------------------------
// Days. Calendar days are whole numbers, so clock changes can't add or lose one.

export const dayNo = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
export const dayNoOf = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / DAY);
export const ymdOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
/** Midday on that day, local time. */
export function dateOf(n: number): Date {
  const u = new Date(n * DAY);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), 12);
}
const dayAt = (iso: string) => dayNo(new Date(iso));

export interface Occurrence {
  key: string;
  flow: MoneyFlow;
  /** Day number. */
  day: number;
  /** It was due by now. `day` is when we plan for it instead, not a promise. */
  late?: boolean;
}

/** Every time a bill or payment happens between two days, both included. */
export function occurrences(flow: MoneyFlow, from: number, to: number): Occurrence[] {
  const first = dayNoOf(flow.date);
  const out: Occurrence[] = [];
  const add = (day: number) => {
    if (day >= from && day <= to) out.push({ key: `${flow.id}:${ymdOf(day)}`, flow, day });
  };
  if (!Number.isFinite(first) || to < first) return out;
  if (flow.every === 'once') {
    add(first);
    return out;
  }
  const step = { week: 7, '2weeks': 14, '4weeks': 28, month: 0, '3months': 0, year: 0 }[flow.every];
  if (step) {
    for (let d = first + Math.max(0, Math.ceil((from - first) / step)) * step; d <= to; d += step) add(d);
    return out;
  }
  const months = { month: 1, '3months': 3, year: 12 }[flow.every as 'month' | '3months' | 'year'];
  const [y, m, dd] = flow.date.split('-').map(Number);
  for (let k = 0; ; k += months) {
    // The 31st becomes the last day of a shorter month.
    const last = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
    const day = Math.round(Date.UTC(y, m - 1 + k, Math.min(dd, last)) / DAY);
    if (day > to) return out;
    add(day);
  }
}

/** The next time it happens, today included, or null when it's over. */
export const nextOf = (flow: MoneyFlow, now: Date): number | null => occurrences(flow, dayNo(now), dayNo(now) + 800)[0]?.day ?? null;

const flowsOf = (m: Money) => m.flows || [];
export const lastCheck = (m: Money): BalanceCheck | undefined => (m.checks || [])[0];
const sum = (l: number[]) => l.reduce((a, x) => a + x, 0);
/** Tidies away floating-point dust, so £12 never shows as £11. */
const pence = (n: number) => Math.round(n * 100) / 100;
/** For daily amounts, always down: half a penny too much a day is a pound short by the summer. */
const penceDown = (n: number) => Math.max(0, Math.floor(n * 100 + 1e-6) / 100);

/** Is this bill or payment already part of the balance the student typed? */
function reflected(o: Occurrence, c: BalanceCheck): boolean {
  if (c.done?.includes(o.key) || c.moves?.some((x) => x.key === o.key)) return true;
  return o.day < dayAt(c.at) && !c.pending?.includes(o.key);
}

// ---------------------------------------------------------------------------------------------
// Where things stand now

export interface Position {
  today: number;
  /** What should be in the account now: the last balance, less what has gone out since. */
  balance: number;
  /** Bills due that are still to come out of that balance. */
  held: Occurrence[];
  /** Money that was due by now, and hasn't been confirmed. */
  late: Occurrence[];
  /** Days since the balance was typed. */
  age: number;
}

export function position(m: Money, now: Date): Position | null {
  const c = lastCheck(m);
  if (!c) return null;
  const today = dayNo(now);
  const checkDay = dayAt(c.at);
  const due = flowsOf(m).flatMap((f) => occurrences(f, checkDay - 31, today)).filter((o) => !reflected(o, c));
  const bills = due.filter((o) => o.flow.kind === 'out');
  // A bill from an earlier day has surely gone by now, unless the student said today that it hasn't.
  const gone = bills.filter((o) => o.day < today && today > checkDay);
  const balance =
    c.amount +
    sum((c.moves || []).map((x) => x.amount)) -
    sum(m.spends.filter((x) => x.at > c.at).map((x) => x.amount)) -
    sum((m.saves || []).filter((x) => x.at > c.at).map((x) => x.amount)) -
    sum(gone.map((o) => o.flow.amount));
  return {
    today,
    balance: pence(balance),
    held: bills.filter((o) => !gone.includes(o)),
    late: due.filter((o) => o.flow.kind === 'in' && o.day >= today - 30),
    age: Math.max(0, today - checkDay),
  };
}

const isFood = (x: { category: string }) => x.category === 'Food shop';

/** Spent today on anything but food, from what was added and from balances typed today. */
export function spentToday(m: Money, now: Date): number {
  const today = dayNo(now);
  const spans = (m.checks || []).filter((c) => c.from && c.out !== undefined && dayAt(c.at) === today && dayAt(c.from) === today);
  const within = (at: string) => spans.some((c) => at > c.from! && at <= c.at);
  const seen = spans.map((c) => {
    const food = sum(m.spends.filter((x) => isFood(x) && x.at > c.from! && x.at <= c.at).map((x) => x.amount)) + (c.food || 0);
    return Math.max(0, c.out! - food);
  });
  return pence(sum(seen) + sum(m.spends.filter((x) => !isFood(x) && dayAt(x.at) === today && !within(x.at)).map((x) => x.amount)));
}

/** How many days of food, from today, have already been bought. */
export function foodInHand(m: Money, now: Date): number {
  const perDay = (m.foodWeekly || 0) / 7;
  if (!perDay) return 0;
  const today = dayNo(now);
  const shops = [
    ...m.spends.filter(isFood).map((x) => ({ at: x.at, amount: x.amount })),
    ...(m.checks || []).filter((c) => c.food).map((c) => ({ at: c.at, amount: c.food! })),
  ]
    .filter((x) => dayAt(x.at) >= today - 14)
    .sort((a, b) => a.at.localeCompare(b.at));
  let until = -Infinity;
  for (const x of shops) {
    const d = dayAt(x.at);
    until = Math.min(d + SHOP_LASTS, Math.max(until, d) + x.amount / perDay);
  }
  return Math.max(0, until - today);
}

// ---------------------------------------------------------------------------------------------
// The number

interface Ahead {
  pos: Position;
  /** Last day of the plan, counting from today as 0. */
  end: number;
  /** For each day from today: money in the account at the end of it, before food and spending. */
  cash: number[];
  /** Food still to buy up to the end of that day. */
  food: number[];
  /** What's truly spare that day: cash, less food, less what must stay in the account. */
  free: number[];
  ins: Occurrence[];
  outs: Occurrence[];
  floor: number;
  /** The plan ends because the student said so, not at a payday. */
  byDate: boolean;
}

/** Money coming in that can be relied on, on the day we plan for it. */
function countedIns(m: Money, pos: Position, to: number): Occurrence[] {
  const sure = flowsOf(m).filter((f) => f.kind === 'in' && !f.maybe);
  const c = lastCheck(m)!;
  const future = sure.flatMap((f) => occurrences(f, pos.today + 1, to)).filter((o) => !reflected(o, c));
  const late = pos.late.filter((o) => !o.flow.maybe && pos.today - o.day <= LATE_GIVE_UP).map((o) => ({ ...o, day: pos.today + LATE_LANDS_IN, late: true }));
  return [...late, ...future].sort((a, b) => a.day - b.day);
}

function ahead(m: Money, now: Date): Ahead | 'balance' | 'end' {
  const pos = position(m, now);
  if (!pos) return 'balance';
  const rolls = (o: Occurrence) => ['week', '2weeks', '4weeks', 'month'].includes(o.flow.every);
  const paydays = countedIns(m, pos, pos.today + ONE_OFF_DAYS).filter((o) => !rolls(o) || o.day <= pos.today + ROLLING_DAYS);
  const lastPay = paydays.length ? paydays[paydays.length - 1].day - pos.today : 0;
  const until = m.lastUntil ? dayNoOf(m.lastUntil) - pos.today : -1;
  if (lastPay < 1 && until < 0) return 'end';
  const byDate = until >= lastPay;
  const end = byDate ? until : lastPay - 1;
  const n = end + (byDate ? 0 : AFTER_DAYS);

  const c = lastCheck(m)!;
  const ins = countedIns(m, pos, pos.today + n);
  const outs = flowsOf(m).filter((f) => f.kind === 'out').flatMap((f) => occurrences(f, pos.today + 1, pos.today + n)).filter((o) => !reflected(o, c)).sort((a, b) => a.day - b.day);
  const floor = (m.keep || 0) - (m.useOverdraft ? m.overdraft || 0 : 0);
  const perDay = (m.foodWeekly || 0) / 7;
  const inHand = foodInHand(m, now);
  const cash: number[] = [];
  const food: number[] = [];
  const free: number[] = [];
  let bal = pos.balance - sum(pos.held.map((o) => o.flow.amount));
  for (let d = 0; d <= n; d++) {
    bal += sum(ins.filter((o) => o.day === pos.today + d).map((o) => o.flow.amount)) - sum(outs.filter((o) => o.day === pos.today + d).map((o) => o.flow.amount));
    cash.push(bal);
    food.push(perDay * Math.max(0, d + 1 - inHand));
    free.push(bal - food[d] - floor);
  }
  return { pos, end, cash, food, free, ins, outs, floor, byDate };
}

/** The most that can go out every day from day `from` on, with `extra` more in the account. */
function steady(a: Ahead, from: number, extra = 0): { rate: number; at: number } {
  let rate = Infinity;
  let at = from;
  for (let d = from; d < a.free.length; d++) {
    const r = (a.free[d] + extra) / (Math.min(d, Math.max(from, a.end)) - from + 1);
    if (r < rate - 1e-9) [rate, at] = [r, d];
  }
  return { rate, at };
}

/** The daily amount from tomorrow, after spending `less` today. */
const fromTomorrow = (a: Ahead, less = 0) => (a.end < 1 ? null : penceDown(steady(a, 1, -less).rate));

export interface SafePlan {
  /** Left to spend today, on top of food and bills. Never below zero. */
  left: number;
  /** Today's whole amount, before anything was spent today. */
  allowance: number;
  spent: number;
  /** How far over today's amount, if it has been passed. */
  over: number;
  /** What each day from tomorrow would be if nothing more is spent today. Null when the plan ends today. */
  tomorrow: number | null;
  /** Not enough for bills and food, even spending nothing else. */
  short: null | {
    amount: number;
    /** The first day there isn't enough. */
    day: number;
    /** The day the whole amount is needed by. */
    by: number;
    /** Money due after that day, if any. */
    next?: Occurrence;
    /** Only short because this was due by now and isn't confirmed. Not a crisis: it's payday. */
    waiting?: Occurrence;
    /** A weekly food amount that would just work, if it isn't too low to live on. */
    foodThatWorks?: number;
    /** The overdraft (not counted) would cover it. */
    overdraftCovers: boolean;
  };
  position: Position;
  /** The day that sets the number: a bill going out, or the last day before money lands. */
  pinch: { day: number; bill?: Occurrence; before?: Occurrence };
  /** The last day of the plan, and the payday right after it (or none, if it ends on a chosen date). */
  end: number;
  /** The sum behind the number. start + income - bills - food - keep + overdraft = spare. */
  why: { start: number; income: number; bills: number; billCount: number; food: number; foodDays: number; keep: number; overdraft: number; spare: number; days: number };
}
export type SafeResult = ({ ready: true } & SafePlan) | { ready: false; missing: 'balance' | 'end' };

/** Money due by now, when every day is fine once it lands. */
function isWaiting(a: Ahead, first: number): Occurrence | undefined {
  const o = a.ins.find((x) => x.late);
  return o && first < o.day - a.pos.today && a.free.every((x, d) => d < o.day - a.pos.today || x >= -0.005) ? o : undefined;
}

export function safePlan(m: Money, now: Date): SafeResult {
  const a = ahead(m, now);
  if (typeof a === 'string') return { ready: false, missing: a };
  const { pos } = a;
  const spent = spentToday(m, now);
  const { rate, at } = steady(a, 0, spent);
  const lowest = a.free.reduce((lo, x, i) => (x < a.free[lo] - 1e-9 ? i : lo), 0);
  const isShort = a.free[lowest] < -0.005;
  const allowance = isShort ? 0 : penceDown(rate);
  const pin = isShort ? lowest : at;
  const day = pos.today + pin;

  let short: SafePlan['short'] = null;
  if (isShort) {
    const first = a.free.findIndex((x) => x < -0.005);
    const amount = pence(-a.free[lowest]);
    // The same plan on less food: the most a week that leaves no day short.
    const eatOn = Math.min(...a.free.map((x, d) => (a.food[d] > 0 ? ((x + a.food[d]) / a.food[d]) * (m.foodWeekly || 0) : x < -0.005 ? -1 : Infinity)));
    const works = Math.floor(eatOn);
    short = {
      amount,
      day: pos.today + first,
      by: day,
      next: a.ins.find((o) => o.day > pos.today + first),
      waiting: isWaiting(a, first),
      foodThatWorks: works >= Math.max(20, (m.foodWeekly || 0) * 0.65) ? works : undefined,
      overdraftCovers: !m.useOverdraft && (m.overdraft || 0) >= amount,
    };
  }

  const start = pence(pos.balance + spent);
  const income = pence(sum(a.ins.filter((o) => o.day <= day).map((o) => o.flow.amount)));
  const billsBy = [...pos.held, ...a.outs.filter((o) => o.day <= day)];
  const bills = pence(sum(billsBy.map((o) => o.flow.amount)));
  return {
    ready: true,
    left: Math.max(0, pence(allowance - spent)),
    allowance,
    spent,
    over: Math.max(0, pence(spent - allowance)),
    tomorrow: fromTomorrow(a),
    short,
    position: pos,
    pinch: {
      day,
      bill: a.outs.filter((o) => o.day === day).sort((x, y) => y.flow.amount - x.flow.amount)[0],
      before: a.ins.find((o) => o.day === day + 1),
    },
    end: pos.today + a.end,
    why: {
      start,
      income,
      bills,
      billCount: billsBy.length,
      food: pence(a.food[pin]),
      foodDays: Math.round((a.food[pin] / ((m.foodWeekly || 0) / 7 || 1)) * 10) / 10,
      keep: m.keep || 0,
      overdraft: m.useOverdraft ? m.overdraft || 0 : 0,
      spare: pence(a.free[pin] + spent),
      days: Math.min(pin, a.end) + 1,
    },
  };
}

/** Pounds to show: always rounded down, so the number is never more than what's safe. */
export const roundSafe = (n: number) => (n >= 1 ? Math.floor(n + 1e-6) : Math.max(0, Math.floor(n * 100 + 1e-6) / 100));

// ---------------------------------------------------------------------------------------------
// Can I afford it?

export interface Afford {
  answer: 'yes' | 'tight' | 'no';
  /** What each day from tomorrow drops to. Null when the plan ends today. */
  then: number | null;
  /** The most that could be spent today without touching food or bills. */
  most: number;
  /** The first day there wouldn't be enough for food and bills. */
  outOn?: number;
  /** Buying it once this lands wouldn't lower the daily amount. */
  wait?: Occurrence;
}

export function canAfford(m: Money, now: Date, amount: number): Afford | null {
  const a = ahead(m, now);
  if (typeof a === 'string') return null;
  const p = safePlan(m, now) as SafePlan;
  const most = Math.max(0, pence(Math.min(...a.free)));
  const then = fromTomorrow(a, amount);
  if (!p.short && amount <= p.left + 0.005) return { answer: 'yes', then, most };
  // Would it be fine once more money lands, living on the daily amount until then?
  const daily = dailyAfter(p);
  const wait = a.ins.find((o) => {
    const i = o.day - a.pos.today;
    if (i <= a.end) return steady(a, i, -amount - p.left - daily * (i - 1)).rate >= Math.max(daily, 1) - 0.005;
    // After the last payday there's no end date to share it over: just check the weeks we can see.
    return a.free.every((x, d) => d < i || x - amount - p.left - Math.max(daily, 1) * d >= 0);
  });
  if (amount > most + 0.005) return { answer: 'no', then: 0, most, outOn: a.pos.today + a.free.findIndex((x) => x - amount < -0.005), wait };
  return { answer: 'tight', then, most, wait };
}

// ---------------------------------------------------------------------------------------------
// What's coming, and how it's really going

export interface Coming extends Occurrence {
  /** In the account at the end of that day, living on the safe amount. Null when there's no plan yet. */
  leaves: number | null;
  counted: boolean;
}

/** What each later day gets, once today's amount is used up (or already passed). */
const dailyAfter = (p: SafePlan) => (p.short ? 0 : p.over ? (p.tomorrow ?? 0) : p.allowance);
/** Money in the account at the end of day `d`, living on the safe amount. */
const livingOnIt = (a: Ahead, p: SafePlan, d: number) => pence(a.cash[d] - a.food[d] - p.left - dailyAfter(p) * Math.min(d, a.end));

export interface WeekAhead {
  /** 1 is the seven days starting today. */
  no: number;
  from: number;
  to: number;
  /** The least there'll be in the account that week, and when. */
  low: number;
  lowDay: number;
  /** Food and bills are paid for every day of it. */
  covered: boolean;
}

/** Week by week to the end of the plan: is there still money for food in week 10? */
export function weeksAhead(m: Money, now: Date): WeekAhead[] {
  const a = ahead(m, now);
  if (typeof a === 'string') return [];
  const p = safePlan(m, now) as SafePlan;
  const weeks: WeekAhead[] = [];
  for (let from = 0; from <= a.end; from += 7) {
    const to = Math.min(from + 6, a.end);
    const w = { no: from / 7 + 1, from: a.pos.today + from, to: a.pos.today + to, low: Infinity, lowDay: a.pos.today + from, covered: true };
    for (let d = from; d <= to; d++) {
      const x = livingOnIt(a, p, d);
      if (x < w.low) [w.low, w.lowDay] = [x, a.pos.today + d];
      if (a.free[d] < -0.005) w.covered = false;
    }
    weeks.push(w);
  }
  return weeks;
}

/** Dated money ahead, with what each day leaves behind. */
export function comingUp(m: Money, now: Date): Coming[] {
  const a = ahead(m, now);
  const pos = position(m, now);
  if (!pos) return [];
  const p = typeof a === 'string' ? null : (safePlan(m, now) as SafePlan);
  const leaves = (day: number) => (typeof a === 'string' || !p ? null : livingOnIt(a, p, Math.min(day - pos.today, a.cash.length - 1)));
  const c = lastCheck(m)!;
  const to = pos.today + (typeof a === 'string' ? 60 : a.cash.length - 1);
  const maybes = flowsOf(m).filter((f) => f.maybe).flatMap((f) => occurrences(f, pos.today + 1, to)).filter((o) => !reflected(o, c));
  const sure = typeof a === 'string' ? flowsOf(m).filter((f) => !f.maybe).flatMap((f) => occurrences(f, pos.today + 1, to)).filter((o) => !reflected(o, c)) : [...a.ins.filter((o) => !pos.late.some((l) => l.key === o.key)), ...a.outs];
  return [...pos.held.map((o) => ({ ...o, day: pos.today })), ...sure, ...maybes]
    .sort((x, y) => x.day - y.day || (x.flow.kind === y.flow.kind ? 0 : x.flow.kind === 'in' ? -1 : 1))
    .map((o) => ({ ...o, leaves: leaves(o.day), counted: !o.flow.maybe }));
}

export interface Pace {
  /** Really going out each day, food included, between the balances typed in the last month. */
  perDay: number;
  /** What the plan allows a day, food included. */
  plan: number;
  /** Carrying on like this, the first day there isn't enough. */
  outOn?: number;
  /** Or what would be left on the last day of the plan. */
  leftAtEnd?: number;
}

/** What the balances say about real spending, once there are four days or more to go on. */
export function pace(m: Money, now: Date): Pace | null {
  const a = ahead(m, now);
  if (typeof a === 'string') return null;
  const spans = (m.checks || []).filter((c) => c.from && c.out !== undefined && now.getTime() - Date.parse(c.from) <= 28 * DAY);
  if (!spans.length) return null;
  const days = (Date.parse(spans[0].at) - Math.min(...spans.map((c) => Date.parse(c.from!)))) / DAY;
  if (days < 4) return null;
  const perDay = pence(Math.max(0, sum(spans.map((c) => c.out!))) / days);
  const p = safePlan(m, now) as SafePlan;
  const left = a.cash.slice(0, a.end + 1).map((x, d) => x - a.floor - perDay * (d + 1));
  const out = left.findIndex((x) => x < -0.005);
  return { perDay, plan: pence((p.tomorrow ?? p.allowance) + (m.foodWeekly || 0) / 7), ...(out >= 0 ? { outOn: a.pos.today + out } : { leftAtEnd: pence(left[left.length - 1]) }) };
}

// ---------------------------------------------------------------------------------------------
// Typing a new balance

/** Bills and payments that may or may not be in the balance being typed now. */
export function balanceAsks(m: Money, now: Date): Occurrence[] {
  const c = lastCheck(m);
  if (!c) return [];
  const today = dayNo(now);
  return flowsOf(m)
    .flatMap((f) => occurrences(f, today - (f.kind === 'in' ? 30 : 3), today + (f.kind === 'in' ? 3 : 0)))
    .filter((o) => !reflected(o, c))
    .sort((a, b) => a.day - b.day);
}

/** What the balance should be before any day-to-day spending, if `keys` have gone through. */
function expected(m: Money, now: Date, keys: string[]): number {
  const c = lastCheck(m)!;
  const asks = balanceAsks(m, now);
  const today = dayNo(now);
  const older = flowsOf(m)
    .filter((f) => f.kind === 'out')
    .flatMap((f) => occurrences(f, dayAt(c.at) - 31, today - 1))
    .filter((o) => !reflected(o, c) && !asks.some((x) => x.key === o.key));
  return (
    c.amount +
    sum((c.moves || []).map((x) => x.amount)) -
    sum((m.saves || []).filter((x) => x.at > c.at).map((x) => x.amount)) -
    sum(older.map((o) => o.flow.amount)) +
    sum(asks.filter((o) => keys.includes(o.key)).map((o) => (o.flow.kind === 'in' ? o.flow.amount : -o.flow.amount)))
  );
}

/**
 * Works out from the balance itself which bills and payments have gone through: £450 less than
 * expected on rent day means the rent has gone. The best match wins; the student can change it.
 */
export function guessGone(m: Money, now: Date, typed: number): string[] {
  const c = lastCheck(m);
  const asks = balanceAsks(m, now).slice(0, 8);
  if (!c || !asks.length) return [];
  const today = dayNo(now);
  const days = Math.max(0, (now.getTime() - Date.parse(c.at)) / DAY);
  const logged = sum(m.spends.filter((x) => x.at > c.at).map((x) => x.amount));
  const p = safePlan(m, now);
  const usual = Math.max(logged, days * (pace(m, now)?.perDay ?? (p.ready ? p.allowance : 10) + (m.foodWeekly || 0) / 7));
  let best: string[] = [];
  let cost = Infinity;
  for (let mask = 0; mask < 1 << asks.length; mask++) {
    const keys = asks.filter((_, i) => mask & (1 << i)).map((o) => o.key);
    const out = expected(m, now, keys) - typed;
    // Money doesn't appear from nowhere, so ending up with more than expected is the worse match.
    let score = out < logged ? (logged - out) * 3 + (usual - logged) : Math.abs(out - usual);
    // When it's a coin toss, lean on the date.
    for (const o of asks) if (keys.includes(o.key) !== o.day < today) score += 0.5;
    if (score < cost - 1e-9) [cost, best] = [score, keys];
  }
  return best;
}

/** What has gone out since the last balance, apart from bills and savings. */
export const outSince = (m: Money, now: Date, typed: number, gone: string[]) => (lastCheck(m) ? pence(expected(m, now, gone) - typed) : 0);

/** The new balance to store. `gone` are the asks that are already in it. */
export function makeCheck(m: Money, now: Date, typed: number, gone: string[], id: string, food?: number): BalanceCheck {
  const c = lastCheck(m);
  const at = now.toISOString();
  if (!c) return { id, amount: typed, at };
  const today = dayNo(now);
  const asks = balanceAsks(m, now);
  const later = (k: string) => dayNoOf(k.slice(-10)) >= today;
  const done = [...new Set([...(c.done || []), ...(c.moves || []).map((x) => x.key), ...gone])].filter(later);
  const pending = asks.filter((o) => o.day < today && !gone.includes(o.key)).map((o) => o.key);
  return {
    id,
    amount: typed,
    at,
    from: c.at,
    out: outSince(m, now, typed, gone),
    ...(food ? { food: pence(food) } : null),
    ...(done.length ? { done } : null),
    ...(pending.length ? { pending } : null),
  };
}

/**
 * Before a bill or payment is changed or removed: fixes what it has already taken since the last
 * balance, so changing next month's rent doesn't put last week's back.
 */
export function freezePast(m: Money, flowId: string, now: Date): BalanceCheck[] | undefined {
  const c = lastCheck(m);
  const f = flowsOf(m).find((x) => x.id === flowId);
  if (!c || !f || f.kind !== 'out') return m.checks;
  const today = dayNo(now);
  if (dayAt(c.at) >= today) return m.checks;
  const past = occurrences(f, dayAt(c.at) - 31, today - 1).filter((o) => !reflected(o, c));
  if (!past.length) return m.checks;
  return [{ ...c, moves: [...(c.moves || []), ...past.map((o) => ({ key: o.key, amount: -f.amount }))] }, ...m.checks!.slice(1)];
}

/** A payment the student says has landed (or, with 0, isn't coming). */
export function markLanded(m: Money, key: string, amount: number): BalanceCheck[] | undefined {
  const c = lastCheck(m);
  if (!c) return m.checks;
  return [{ ...c, moves: [...(c.moves || []).filter((x) => x.key !== key), { key, amount }] }, ...m.checks!.slice(1)];
}
