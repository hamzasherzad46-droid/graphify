/**
 * Little bits of money advice. `smartTip` reads this week's spending and picks the one thing worth
 * saying right now; the general tips rotate by day when there's nothing specific to say.
 */
import type { HomeNation, Money, SpendCategory } from '@/data/types';
import { DAY_NAMES, daysUntil, fmtDate } from './date';
import { gbp, nextInstalment, paysMonthly, type WeekStats } from './money';
import type { TopicKey } from './money-links';

export interface MoneyTip {
  id: string;
  icon: string;
  title: string;
  body: string;
  tone?: 'good' | 'warn';
  /** A topic sheet to open, or a screen in the app. */
  link?: { label: string; topic?: TopicKey; route?: string };
}

/** Weekly amounts worth a nudge, and what to say. */
const CATEGORY_NUDGE: Partial<Record<SpendCategory, { over: number; what: string; advice: string; link?: MoneyTip['link'] }>> = {
  Takeaway: { over: 15, what: 'takeaways', advice: 'Batch cook one big pot on Sunday and you’ve got three dinners for the price of one takeaway.' },
  'Coffee & snacks': { over: 10, what: 'coffee and snacks', advice: 'A flask and a snack from home a few days a week makes a real dent.' },
  'Eating out': {
    over: 25,
    what: 'eating out',
    advice: 'Lots of cafés and restaurants do student discount. Check before you order.',
    link: { label: 'Student discounts', topic: 'discounts' },
  },
  'Going out': { over: 30, what: 'going out', advice: 'Take out cash for what you planned and leave your card at home. Pre-drinks at home help too.' },
  Travel: { over: 15, what: 'travel', advice: 'A railcard takes a third off most train fares and usually pays for itself in a couple of trips.', link: { label: 'See railcards', topic: 'travel' } },
  Shopping: {
    over: 30,
    what: 'shopping',
    advice: 'Try the 24-hour rule: if you still want it tomorrow, buy it then, with a student discount.',
    link: { label: 'Student discounts', topic: 'discounts' },
  },
  'Food shop': { over: 50, what: 'food shopping', advice: 'Own-brand basics and evening yellow-sticker reductions can cut a food shop a lot.' },
};

/** The single most useful thing to say about this week, or null when nothing stands out. */
export function smartTip(m: Money, w: WeekStats, now = new Date()): MoneyTip | null {
  const { limit, spent, left, perDay, elapsed, dayIdx, daysLeft } = w;

  if (limit !== undefined && left !== undefined && left < 0) {
    return {
      id: 'over',
      icon: 'alert-circle-outline',
      tone: 'warn',
      title: `${gbp(-left)} over this week`,
      body: dayIdx < 6 ? 'No stress. A few cook-at-home days gets you back on track, and the week starts fresh on Monday.' : 'It resets tomorrow. Next week, check here before a big spend.',
    };
  }

  if (limit && left !== undefined && daysLeft >= 2 && spent / limit > elapsed + 0.25) {
    return {
      id: 'pace',
      icon: 'speedometer-outline',
      tone: 'warn',
      title: `${Math.round((spent / limit) * 100)}% of this week’s money gone by ${DAY_NAMES[dayIdx]}`,
      body: `Keep to about ${gbp(perDay ?? 0)} a day until Sunday and you’ll finish the week on budget.`,
    };
  }

  // The category furthest over its nudge level.
  let best: { key: SpendCategory; amount: number; ratio: number } | null = null;
  for (const c of w.byCat) {
    const n = CATEGORY_NUDGE[c.key];
    if (!n || c.amount < n.over) continue;
    const ratio = c.amount / n.over;
    if (!best || ratio > best.ratio) best = { ...c, ratio };
  }
  if (best) {
    const n = CATEGORY_NUDGE[best.key]!;
    return {
      id: `cat-${best.key}`,
      icon: 'bulb-outline',
      title: `${gbp(best.amount)} on ${n.what} this week`,
      body: `That’s about ${gbp(best.amount * 12)} over a term at this rate. ${n.advice}`,
      link: n.link,
    };
  }

  const pay = paydayTip(m.home, now);
  if (pay) return pay;

  if (limit === undefined) {
    return {
      id: 'no-budget',
      icon: 'wallet-outline',
      title: 'Set a weekly budget',
      body: 'Pick one number for food, travel and fun. We’ll show what’s left each day.',
      link: { label: 'Set my budget', route: '/money/setup' },
    };
  }

  if (spent > 0 && left !== undefined && left >= 0) {
    return {
      id: 'on-track',
      icon: 'checkmark-circle-outline',
      tone: 'good',
      title: 'You’re on track',
      body: `About ${gbp(perDay ?? 0)} a day until Sunday. Whatever’s left at the end of the week can go into savings.`,
    };
  }
  return null;
}

function paydayTip(home: HomeNation | undefined, now: Date): MoneyTip | null {
  if (paysMonthly(home)) return null;
  const pay = nextInstalment(now);
  const days = daysUntil(pay.toISOString(), now);
  if (days > 14 || days < 0) return null;
  return {
    id: 'payday',
    icon: 'calendar-outline',
    title: `Student Finance lands in about ${days} day${days === 1 ? '' : 's'}`,
    body: `Usually around ${fmtDate(pay)}. Check the exact date in your account, and make sure your bank details are up to date.`,
    link: { label: 'Student Finance', topic: 'finance' },
  };
}

export const GENERAL_TIPS: MoneyTip[] = [
  { id: 'g-list', icon: 'list-outline', title: 'One shop a week, with a list', body: 'Popping to the shop every day adds up fast. One planned shop keeps it in check.' },
  { id: 'g-own', icon: 'cart-outline', title: 'Try own brands', body: 'Supermarket own-brand pasta, rice, tins and cereal are usually much cheaper and taste the same.' },
  { id: 'g-yellow', icon: 'pricetag-outline', title: 'Look for yellow stickers', body: 'Supermarkets reduce food near closing time. Great for tonight’s dinner, or freeze it.' },
  { id: 'g-batch', icon: 'restaurant-outline', title: 'Cook once, eat three times', body: 'A big pot of chilli, curry or pasta sauce does several meals. Freeze portions for busy days.' },
  { id: 'g-subs', icon: 'repeat-outline', title: 'Check your subscriptions', body: 'Cancel anything you haven’t used this month. Keep the rest on student prices.', link: { label: 'Student discounts', topic: 'discounts' } },
  { id: 'g-council', icon: 'home-outline', title: 'Student houses don’t pay Council Tax', body: 'If everyone you live with is a full-time student, tell your council and you won’t be charged.', link: { label: 'Extra money & help', topic: 'help' } },
  { id: 'g-tv', icon: 'tv-outline', title: 'You might not need a TV Licence', body: 'It’s only for live TV and BBC iPlayer. Netflix, YouTube videos and catch-up on other apps don’t need one.', link: { label: 'Extra money & help', topic: 'help' } },
  { id: 'g-rail', icon: 'train-outline', title: 'Going home by train?', body: 'A 16–25 Railcard takes a third off most fares. Full-time mature students can get one too.', link: { label: 'See railcards', topic: 'travel' } },
  { id: 'g-ask', icon: 'chatbubble-ellipses-outline', title: 'Always ask for student discount', body: 'Lots of places give one even without a sign. It only takes a second to ask.', link: { label: 'Student discounts', topic: 'discounts' } },
  { id: 'g-lunch', icon: 'fast-food-outline', title: 'Bring lunch twice a week', body: 'A packed lunch twice a week instead of a meal deal saves more than you’d think over a term.' },
  { id: 'g-cash', icon: 'cash-outline', title: 'Nights out: take cash', body: 'Take out what you planned to spend and leave your card at home.' },
  { id: 'g-books', icon: 'book-outline', title: 'Don’t buy every book new', body: 'Check the library first, then buy second-hand from students in the year above.' },
  { id: 'g-overdraft', icon: 'card-outline', title: 'Your overdraft isn’t extra money', body: 'A student account’s interest-free overdraft is great for emergencies. Try not to spend it day to day.' },
  { id: 'g-small', icon: 'leaf-outline', title: 'Save little and often', body: 'Putting £5 away whenever you can adds up without you noticing. Tap +£5 under Savings.' },
  { id: 'g-hardship', icon: 'heart-outline', title: 'Struggling? Your uni can help', body: 'Most unis have a hardship fund for students who are short of money. It usually doesn’t need paying back.', link: { label: 'Extra money & help', topic: 'help' } },
];

/** Today's general tip, moved on by `offset` when "Another tip" is tapped. */
export function generalTip(now = new Date(), offset = 0): MoneyTip {
  const day = Math.floor(now.getTime() / 86_400_000);
  return GENERAL_TIPS[(day + offset) % GENERAL_TIPS.length];
}
