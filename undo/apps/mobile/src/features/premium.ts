import type { PremiumPlanDto, PremiumStatusDto } from '@undo/shared';

const UNIT: Record<PremiumPlanDto['interval'], [string, string]> = {
  day: ['day', 'days'],
  week: ['week', 'weeks'],
  month: ['month', 'months'],
  year: ['year', 'years'],
};

/** "1 month", "3 months", "1 year". */
export function planLength(p: Pick<PremiumPlanDto, 'interval' | 'intervalCount'>): string {
  const [one, many] = UNIT[p.interval];
  return `${p.intervalCount} ${p.intervalCount === 1 ? one : many}`;
}

/** "£19.99 a month", "£49.99 every 3 months". */
export function planPrice(p: PremiumPlanDto): string {
  const [one, many] = UNIT[p.interval];
  return p.intervalCount === 1 ? `${p.priceLabel} a ${one}` : `${p.priceLabel} every ${p.intervalCount} ${many}`;
}

export function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** One line about someone's Premium, for the You tab and the console. */
export function statusLine(s: PremiumStatusDto): string {
  if (!s.active || !s.until) return 'Not active';
  if (s.source === 'staff_grant') return `On until ${longDate(s.until)} (given by the UNDO team)`;
  if (s.problem === 'payment_failed') return 'On, but the last payment didn’t go through';
  return s.renews ? `On · renews ${longDate(s.until)}` : `On until ${longDate(s.until)} · won’t renew`;
}
