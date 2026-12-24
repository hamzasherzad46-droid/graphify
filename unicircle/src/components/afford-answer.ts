/** The words for "can I afford it?", shared by Money and the box on Today. */
import { canAfford, roundSafe, type SafePlan } from '@/lib/safe-spend';
import { gbp, gbpp, landsOn, onDay } from '@/lib/money';
import { colors } from '@/lib/theme';
import type { Money } from '@/data/types';

/** A daily amount or a limit, always rounded down. */
const safe = (n: number) => gbpp(roundSafe(n));

export interface AffordLook {
  answer: 'yes' | 'tight' | 'no';
  icon: 'checkmark-circle' | 'alert-circle' | 'close-circle';
  color: string;
  title: string;
  body: string;
}

export function affordLook(m: Money, p: SafePlan, now: Date, amount: number): AffordLook | null {
  const a = amount > 0 ? canAfford(m, now, amount) : null;
  if (!a) return null;
  const daily = p.over ? (p.tomorrow ?? 0) : p.allowance;
  const wait = a.wait ? ` Wait until ${landsOn(a.wait)} and you’re fine.` : '';
  if (a.answer === 'yes') return { answer: 'yes', icon: 'checkmark-circle', color: colors.success, title: 'Yes', body: `It fits in today. You’ll have ${safe(p.left - amount)} left for the rest of the day.` };
  if (a.answer === 'tight')
    return {
      answer: 'tight',
      icon: 'alert-circle',
      color: colors.warning,
      title: 'Yes, but you’ll feel it',
      body: (a.then === null ? `It uses most of the ${safe(a.most)} you have left.` : `It takes you from ${safe(daily)} a day down to ${safe(a.then)}. Food and bills are still covered.${wait}`).trim(),
    };
  return {
    answer: 'no',
    icon: 'close-circle',
    color: colors.danger,
    title: p.short?.waiting ? 'Not yet' : 'No',
    body: (p.short?.waiting
      ? `Hold off until ${landsOn(p.short.waiting)}.`
      : p.short
        ? `You’re already ${gbp(Math.ceil(p.short.amount))} short for food and bills.${wait}`
        : `You’d run out of money for food and bills on ${onDay(a.outOn!)}. ${a.most >= 1 ? `The very most you could spend is ${safe(a.most)}.` : ''}${wait}`
    ).trim(),
  };
}
