/**
 * The maths behind "Safe to spend today". No screens or database in here, so it
 * can be tested on its own.
 *
 * Amounts are whole pence. A "day" is a whole number (days since 1 Jan 1970), so
 * there are no time zones or clock changes to get wrong.
 *
 * The rule: find the most you could spend EVERY day, starting today, such that on
 * no single day would the bank run dry, after bills and food. Each future day sets
 * its own limit (money available by then / days until then). The lowest limit is
 * the answer, and the day it falls on is the "pinch".
 *
 * When it's unclear, it goes for the smaller number:
 *   - On any given day, bills and spending leave BEFORE money lands.
 *   - Money due at a weekend is counted from the Monday.
 *   - An overdraft is never counted as money you have.
 */

export type Direction = 'out' | 'in';
export type Repeat = 'once' | 'week' | 'fortnight' | 'fourweek' | 'month';

export interface MoneyItem {
  id: string;
  direction: Direction;
  name: string;
  amount: number;
  dueOn: string; // YYYY-MM-DD
  repeats: Repeat;
  endsOn: string | null;
}

export interface LogEntry {
  id: string;
  kind: 'spend' | 'food';
  amount: number;
  spentOn: string;
}

export interface Money {
  /** What was in the bank at the START of `on`: anything logged that day comes off it. */
  balance: { amount: number; on: string; typedAt: string | null } | null;
  foodWeekly: number;
  cushion: number;
  termStartsOn: string | null;
  items: MoneyItem[];
  log: LogEntry[];
  /** confirmationKey -> was it already in the balance that was typed? */
  confirmed: Record<string, boolean>;
}

const DAY_MS = 86_400_000;
const STEP = { week: 7, fortnight: 14, fourweek: 28 } as const;
const RUNWAY = 70; // always look at least ten weeks ahead
const FURTHEST = 400;
const TINY = 1e-6;

const utcDay = (y: number, month0: number, d: number) => Math.round(Date.UTC(y, month0, d) / DAY_MS);
const parts = (iso: string) => iso.split('-').map(Number) as [number, number, number];

export function toDay(iso: string): number {
  const [y, m, d] = parts(iso);
  return utcDay(y, m - 1, d);
}
export const toIso = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
/** Today on the phone's own calendar. */
export const dayOf = (now: Date) => utcDay(now.getFullYear(), now.getMonth(), now.getDate());
export const weekday = (day: number) => (day + 3) % 7; // 0 = Monday
export const monday = (day: number) => day - weekday(day);
/** Banks don't move money at weekends: Saturday and Sunday become Monday. */
export const bankDay = (day: number) => (weekday(day) > 4 ? monday(day) + 7 : day);

/** Every day an item falls on, between two days (inclusive). */
export function datesOf(item: MoneyItem, from: number, to: number): number[] {
  const start = toDay(item.dueOn);
  if (item.repeats === 'once') return start >= from && start <= to ? [start] : [];

  const last = item.endsOn ? Math.min(to, toDay(item.endsOn)) : to;
  const out: number[] = [];
  if (item.repeats === 'month') {
    const [y, m, d] = parts(item.dueOn);
    for (let k = 0; ; k++) {
      // The 31st becomes the last day of shorter months.
      const daysInMonth = new Date(Date.UTC(y, m + k, 0)).getUTCDate();
      const day = utcDay(y, m - 1 + k, Math.min(d, daysInMonth));
      if (day > last) break;
      if (day >= from) out.push(day);
    }
  } else {
    const step = STEP[item.repeats];
    const first = start + Math.max(0, Math.ceil((from - start) / step)) * step;
    for (let day = first; day <= last; day += step) out.push(day);
  }
  return out;
}

const total = <T>(list: T[], amount: (x: T) => number) => list.reduce((sum, x) => sum + amount(x), 0);

export const confirmationKey = (itemId: string, day: number) => `${itemId}@${toIso(day)}`;

export interface Unsure {
  item: MoneyItem;
  day: number;
  key: string;
  /** Are we treating it as already in the balance? */
  counted: boolean;
}

/** Items due today (or over a weekend that hasn't cleared): already in the balance, or not yet? */
export function unsureItems(money: Money, today: number): Unsure[] {
  return money.items.flatMap((item) =>
    datesOf(item, today - 2, today)
      .filter((day) => bankDay(day) >= today)
      .map((day) => {
        const key = confirmationKey(item.id, day);
        // Until told otherwise: income has landed (don't add it twice), bills haven't left.
        return { item, day, key, counted: money.confirmed[key] ?? item.direction === 'in' };
      }),
  );
}

function lastDay(money: Money, today: number): number {
  let end = today + RUNWAY - 1;
  if (money.termStartsOn) {
    const weekTenEnds = monday(toDay(money.termStartsOn)) + RUNWAY - 1;
    if (weekTenEnds - today < 200) end = Math.max(end, weekTenEnds);
  }
  for (const i of money.items) if (i.repeats === 'once') end = Math.max(end, bankDay(toDay(i.dueOn)));
  return Math.min(end, today + FURTHEST);
}

export interface PlanDay {
  day: number;
  bills: MoneyItem[];
  lands: MoneyItem[];
  /** Spare money by the end of this day, after bills and food, before anything lands. */
  free: number;
}

export interface Plan {
  today: number;
  days: PlanDay[];
  /** The number: the most you can spend every day without running dry. */
  safe: number;
  spent: number;
  shopped: number;
  /** The number, less what's already been spent today. Below zero means over. */
  left: number;
  /** What should be in the bank right now. */
  inBank: number;
  /** The day that sets the number. */
  pinch: PlanDay;
  /** The first day the money runs out even with no spending, or null. */
  runsOut: PlanDay | null;
  lowest: PlanDay;
  /** How much more is needed to get through. */
  short: number;
}

export function makePlan(money: Money, today: number): Plan {
  if (!money.balance) throw new Error('makePlan needs a balance');
  const loggedToday = money.log.filter((l) => toDay(l.spentOn) === today);
  const spent = total(loggedToday.filter((l) => l.kind === 'spend'), (l) => l.amount);
  const shopped = total(loggedToday.filter((l) => l.kind === 'food'), (l) => l.amount);

  const days: PlanDay[] = Array.from({ length: lastDay(money, today) - today + 1 }, (_, t) => ({
    day: today + t, bills: [], lands: [], free: 0,
  }));
  const place = (item: MoneyItem, day: number) => {
    if (item.direction === 'out') days[Math.max(0, day - today)]?.bills.push(item);
    else days[bankDay(day) - today]?.lands.push(item);
  };
  for (const u of unsureItems(money, today)) if (!u.counted) place(u.item, u.day);
  for (const item of money.items)
    for (const day of datesOf(item, today + 1, today + days.length - 1)) place(item, day);

  // Food: this week's share for the days left. A logged shop covers the days from that
  // shop to Sunday first, so it isn't charged to the daily number as well.
  const daysLeft = 7 - weekday(today);
  const shops = money.log.filter((l) => l.kind === 'food' && toDay(l.spentOn) >= monday(today));
  const first = Math.min(today, ...shops.map((l) => toDay(l.spentOn)));
  const needed = (money.foodWeekly * (7 - weekday(first))) / 7;
  const foodThisWeek = Math.min(
    (money.foodWeekly * daysLeft) / 7,
    Math.max(0, needed - total(shops, (l) => l.amount)),
  );

  let cash = money.balance.amount - shopped - money.cushion;
  days.forEach((d, t) => {
    cash -= total(d.bills, (i) => i.amount) + (t < daysLeft ? foodThisWeek / daysLeft : money.foodWeekly / 7);
    d.free = cash;
    cash += total(d.lands, (i) => i.amount);
  });

  const perDay = (d: PlanDay) => d.free / (d.day - today + 1);
  const pinch = days.reduce((a, d) => (perDay(d) < perDay(a) - 1e-9 ? d : a));
  const lowest = days.reduce((a, d) => (d.free < a.free ? d : a));
  const runsOut = days.find((d) => d.free < -TINY) ?? null;
  const safe = Math.max(0, Math.floor(perDay(pinch) + TINY));

  return {
    today, days, safe, spent, shopped, pinch, lowest, runsOut,
    left: safe - spent,
    inBank: money.balance.amount - spent - shopped,
    short: runsOut ? Math.ceil(-lowest.free - TINY) : 0,
  };
}

/** If `spentToday` is spent today in total, what does that do from tomorrow on? */
export function afterSpending(plan: Plan, spentToday: number) {
  let rate = Infinity;
  let low = 0;
  let runsOut: PlanDay | null = null;
  for (const d of plan.days) {
    const free = d.free - spentToday;
    if (free < -TINY) {
      runsOut ??= d;
      low = Math.min(low, free);
    }
    if (d.day > plan.today) rate = Math.min(rate, free / (d.day - plan.today));
  }
  return { rate: Math.max(0, Math.floor(rate + TINY)), runsOut, short: Math.ceil(-low - TINY) };
}

/** Week numbers count from the start of term if we know it, otherwise from today. */
export function weekNumber(money: Money, today: number, day: number): number {
  const term = money.termStartsOn ? monday(toDay(money.termStartsOn)) : null;
  const inTerm = term !== null && today - term < 210 && term - today < 140;
  return Math.floor((day - (inTerm ? term : today)) / 7) + 1;
}

export interface WeekLow {
  week: number;
  /** The least there'll be in the bank that week, if you spend the number every day. */
  low: number;
  day: number;
}

/** One entry per week, for the chart. */
export function weeklyLows(money: Money, plan: Plan): WeekLow[] {
  const weeks = new Map<number, WeekLow>();
  for (const d of plan.days) {
    const week = weekNumber(money, plan.today, d.day);
    const low = d.free - plan.safe * (d.day - plan.today + 1) + money.cushion;
    const seen = weeks.get(week);
    if (!seen || low < seen.low) weeks.set(week, { week, low, day: d.day });
  }
  return [...weeks.values()];
}
