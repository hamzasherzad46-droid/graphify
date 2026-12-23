/** Little bits of money advice, a different one each day. */
import type { TopicKey } from './money-links';

export interface MoneyTip {
  id: string;
  icon: string;
  title: string;
  body: string;
  /** A topic sheet to open, or a screen in the app. */
  link?: { label: string; topic?: TopicKey; route?: string };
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
