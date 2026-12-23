/** Turns the maths into short plain sentences, and typed text into amounts and dates. */
import {
  afterSpending, toDay, toIso, weekday, weekNumber,
  type Money, type MoneyItem, type Plan, type Repeat,
} from './calculator';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Fri 15 Jan" */
export function dayText(day: number): string {
  const [, m, d] = toIso(day).split('-').map(Number) as [number, number, number];
  return `${WEEKDAYS[weekday(day)]} ${d} ${MONTHS[m - 1]}`;
}

/** 64218 -> "£642.18", 48000 -> "£480", 93 -> "93p" */
export function gbp(pence: number): string {
  const p = Math.abs(Math.round(pence));
  const sign = pence < 0 && p > 0 ? '−' : '';
  if (p > 0 && p < 100) return `${sign}${p}p`;
  const pounds = String(Math.floor(p / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
  return `${sign}£${pounds}${p % 100 ? `.${String(p % 100).padStart(2, '0')}` : ''}`;
}

/** The headline number: whole pounds, always rounded down. Pence only matter under a tenner. */
export const headline = (pence: number) => gbp(pence >= 1000 ? Math.floor(pence / 100) * 100 : pence);

/** For putting an amount back in a text box: 64218 -> "642.18" */
export const forTyping = (pence: number) => (Math.abs(pence) / 100).toFixed(2);

/** "£1,250.50" -> 125050. Null if it isn't a plain amount. */
export function parsePence(text: string): number | null {
  let t = text.replace(/[£\s]/g, '');
  // Some phone keypads have a comma instead of a dot: "12,50" is £12.50, not £1,250.
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  t = t.replace(/,/g, '');
  if (!/^(\d{1,6}(\.\d{0,2})?|\.\d{1,2})$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** Adds the slashes while you type: "1501" -> "15/01" */
export function typeDate(text: string): string {
  const d = text.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
}

/** "15/01" or "15/01/2027" -> "2027-01-15". With no year, `pick` chooses the next or the nearest one. */
export function parseDate(text: string, today: number, pick: 'next' | 'nearest' = 'next'): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(text.trim());
  if (!m) return null;
  const real = (y: number) => {
    const iso = `${y}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
    const date = new Date(`${iso}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
  };
  if (m[3]) return Number(m[3]) >= 2000 && Number(m[3]) < 2100 ? real(Number(m[3])) : null;
  const thisYear = Number(toIso(today).slice(0, 4));
  const options = [thisYear - 1, thisYear, thisYear + 1].map(real).filter((x): x is string => !!x);
  if (pick === 'next') return options.find((iso) => toDay(iso) >= today) ?? null;
  return options.sort((a, b) => Math.abs(toDay(a) - today) - Math.abs(toDay(b) - today))[0] ?? null;
}

/** "2027-01-15" -> "15/01/2027" */
export const dateForTyping = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '');

export const REPEAT_LABEL: Record<Repeat, string> = {
  once: 'Just once',
  week: 'Every week',
  fortnight: 'Every 2 weeks',
  fourweek: 'Every 4 weeks',
  month: 'Every month',
};

const names = (items: MoneyItem[]) => [...new Set(items.map((i) => i.name))].join(' and ');

/** Why the number is what it is, in a sentence or two. */
export function reason(money: Money, plan: Plan): string {
  const kept = money.cushion ? `, keeping your ${gbp(money.cushion)} cushion` : '';
  if (plan.runsOut) {
    const { day, bills, lands } = plan.runsOut;
    const when = bills.length ? `, when ${names(bills)} leaves` : '';
    const sameDay = bills.length && lands.length
      ? ` You’re paid that day too (${names(lands)}), but banks usually take bills first.` : '';
    return `You run out on ${dayText(day)}${when}. You need ${gbp(plan.short)} more by ${dayText(plan.lowest.day)}${kept}.${sameDay}`;
  }
  const over = plan.left < 0
    ? `You’re ${gbp(-plan.left)} over. From tomorrow it’s ${gbp(afterSpending(plan, plan.spent).rate)} a day. ` : '';
  const { pinch } = plan;
  const until = pinch.lands.length
    ? `Your money has to last until ${dayText(pinch.day)} (${names(pinch.lands)})`
    : `Your money has to last to ${dayText(pinch.day)}`;
  const biggest = plan.days
    .filter((d) => d.day <= pinch.day)
    .flatMap((d) => d.bills)
    .sort((a, b) => b.amount - a.amount)[0];
  return `${over}${until}${biggest ? `, with ${biggest.name} (${gbp(biggest.amount)}) to pay before then` : ''}${kept}.`;
}

/** What's missing, so nobody trusts a number that's too high. Null when nothing is. */
export function whatsMissing(money: Money, plan: Plan): string | null {
  const missing = [
    !money.items.some((i) => i.direction === 'out') && 'your rent and bills',
    !money.foodWeekly && 'what you need for food',
  ].filter(Boolean);
  if (missing.length)
    return plan.runsOut
      ? `And that’s before ${missing.join(' and ')}. Add it below.`
      : `Too high until you add ${missing.join(', plus ')}, below.`;
  if (!money.items.some((i) => i.direction === 'in'))
    return plan.runsOut
      ? 'No loan or payday added yet. If you have money coming, add it below.'
      : 'No loan or payday added yet, so this spreads what you’ve got over the whole ten weeks.';
  return null;
}

/** "Can I afford this?" */
export function verdict(plan: Plan, amount: number): { title: string; detail: string; bad: boolean } {
  if (plan.runsOut) return { title: 'Not from this money.', detail: 'You’re already short.', bad: true };
  const then = afterSpending(plan, plan.spent + amount);
  if (then.runsOut)
    return {
      title: 'Don’t.',
      detail: `You’d be ${gbp(then.short)} short by ${dayText(plan.lowest.day)}, and the money first runs out on ${dayText(then.runsOut.day)}.`,
      bad: true,
    };
  if (amount <= plan.left) return { title: 'Fine.', detail: `${gbp(plan.left - amount)} left for today after that.`, bad: false };
  const now = afterSpending(plan, plan.spent).rate;
  return {
    title: `${gbp(amount - Math.max(0, plan.left))} too much.`,
    detail: `You’d drop to ${gbp(then.rate)} a day from tomorrow${now > then.rate ? `, instead of ${gbp(now)}` : ''}.`,
    bad: true,
  };
}

/** "Food is covered to week 10" */
export function runwayTitle(money: Money, plan: Plan): string {
  if (plan.runsOut) {
    const week = weekNumber(money, plan.today, plan.runsOut.day);
    return `${money.foodWeekly ? 'Food money runs' : 'You run'} out ${week > 0 ? `in week ${week}` : 'before term starts'}`;
  }
  const last = plan.days[plan.days.length - 1] ?? plan.pinch;
  return `${money.foodWeekly ? 'Food is covered' : 'Checked'} to week ${weekNumber(money, plan.today, last.day)}`;
}
