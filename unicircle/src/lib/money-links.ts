/**
 * Official places students save money or get money, each with one line of advice.
 * Every address was checked against the organisation's own site. Prices are left out on
 * purpose because they change; the sites have the current ones.
 */
import type { HomeNation } from '@/data/types';

export interface MoneyLink {
  title: string;
  body: string;
  url: string;
  icon: string;
}

export type TopicKey = 'travel' | 'discounts' | 'finance' | 'help';

export interface Topic {
  key: TopicKey;
  title: string;
  /** Shown on the tile on the Money tab. */
  short: string;
  icon: string;
  tip: string;
  links: MoneyLink[];
}

export const TOPICS: Record<TopicKey, Topic> = {
  travel: {
    key: 'travel',
    title: 'Railcards & travel',
    short: '⅓ off trains',
    icon: 'train-outline',
    tip: 'A railcard usually pays for itself after a couple of trips home. Advance tickets are cheapest, so book as early as you can.',
    links: [
      {
        title: '16–25 Railcard',
        body: 'A third off most train fares. Full-time students aged 26 and over can get one too.',
        url: 'https://www.railcard.co.uk/16-25-railcard/',
        icon: 'train-outline',
      },
      {
        title: '26–30 Railcard',
        body: 'A third off most train fares if you’re 26 to 30. It lives on your phone.',
        url: 'https://www.railcard.co.uk/26-30-railcard/',
        icon: 'train-outline',
      },
      {
        title: 'Young Persons Coachcard',
        body: 'A third off National Express coaches, for 16 to 26-year-olds and full-time students.',
        url: 'https://www.nationalexpress.com/en/offers/coachcards/young-person',
        icon: 'bus-outline',
      },
    ],
  },
  discounts: {
    key: 'discounts',
    title: 'Student discounts',
    short: 'UNiDAYS & more',
    icon: 'pricetags-outline',
    tip: 'Ask “Do you do student discount?” before you pay, even when there’s no sign. Join more than one app, as they have different deals.',
    links: [
      { title: 'UNiDAYS', body: 'Free. Discounts at hundreds of shops, online and in store.', url: 'https://www.myunidays.com/GB/en-GB', icon: 'pricetag-outline' },
      { title: 'Student Beans', body: 'Free. Codes for fashion, food, tech and travel.', url: 'https://www.studentbeans.com/uk', icon: 'pricetag-outline' },
      { title: 'TOTUM', body: 'The NUS student discount card, with a digital card on your phone.', url: 'https://www.totum.com', icon: 'card-outline' },
      { title: 'Spotify Premium Student', body: 'Premium at a student price while you study.', url: 'https://www.spotify.com/uk/student/', icon: 'musical-note-outline' },
      { title: 'Amazon Prime Student', body: 'A long free trial, then Prime at half price.', url: 'https://www.amazon.co.uk/joinstudent', icon: 'cube-outline' },
      { title: 'Too Good To Go', body: 'Unsold food from cafés, bakeries and shops for a few pounds.', url: 'https://www.toogoodtogo.com/en-gb', icon: 'leaf-outline' },
    ],
  },
  finance: {
    key: 'finance',
    title: 'Student Finance',
    short: 'Payments & sign in',
    icon: 'school-outline',
    tip: 'Payment dates are in your account. Update your bank details at least 4 working days before a payment, and you’ll get a text when it’s on its way.',
    links: [], // depends on where you live, see financeLinks()
  },
  help: {
    key: 'help',
    title: 'Extra money & help',
    short: 'Grants & money off',
    icon: 'heart-outline',
    tip: 'If money gets tight, tell your uni’s student support or money advice team early. Help from your uni usually doesn’t need paying back.',
    links: [], // includes your uni's own hardship fund, see helpLinks()
  },
};

export const TOPIC_ORDER: TopicKey[] = ['travel', 'discounts', 'finance', 'help'];

export const NATIONS: HomeNation[] = ['England', 'Wales', 'Scotland', 'Northern Ireland'];
export const NATION_SHORT: Record<HomeNation, string> = { England: 'England', Wales: 'Wales', Scotland: 'Scotland', 'Northern Ireland': 'NI' };

/** Student Finance depends on where you normally live, not where you study. */
export function financeLinks(home: HomeNation = 'England'): MoneyLink[] {
  switch (home) {
    case 'Wales':
      return [
        { title: 'Student Finance Wales', body: 'Sign in, check your payments and see what you can get.', url: 'https://www.studentfinancewales.co.uk', icon: 'school-outline' },
      ];
    case 'Scotland':
      return [
        { title: 'SAAS', body: 'Student Awards Agency Scotland: apply, sign in and check payments. Your loan is paid monthly.', url: 'https://www.saas.gov.uk', icon: 'school-outline' },
      ];
    case 'Northern Ireland':
      return [
        { title: 'Student Finance NI', body: 'Sign in, check your payments and see what you can get.', url: 'https://www.studentfinanceni.co.uk', icon: 'school-outline' },
      ];
    default:
      return [
        { title: 'Sign in to Student Finance', body: 'Check payment dates, update bank details and apply for next year.', url: 'https://www.gov.uk/student-finance-register-login', icon: 'log-in-outline' },
        { title: 'What you can get', body: 'Loans for fees and living costs, and how much.', url: 'https://www.gov.uk/student-finance', icon: 'school-outline' },
        { title: 'Extra help from Student Finance', body: 'Grants if you have children, an adult who depends on you, or a disability.', url: 'https://www.gov.uk/student-finance/extra-help', icon: 'add-circle-outline' },
      ];
  }
}

export function helpLinks(university?: string): MoneyLink[] {
  const uni = university?.trim();
  return [
    {
      title: uni ? `${uni} hardship fund` : 'Your uni’s hardship fund',
      body: 'Money from your uni if you’re struggling. It usually doesn’t need paying back.',
      url: `https://www.google.com/search?q=${encodeURIComponent(`${uni || 'university'} hardship fund`)}`,
      icon: 'heart-outline',
    },
    { title: 'Bursaries & scholarships', body: 'Extra money your uni may give you, on top of Student Finance.', url: 'https://www.gov.uk/extra-money-university-college-study', icon: 'ribbon-outline' },
    { title: 'Disabled Students’ Allowance', body: 'Help with study costs from a disability, health or mental health condition. Not paid back.', url: 'https://www.gov.uk/disabled-students-allowances-dsas', icon: 'accessibility-outline' },
    { title: 'Council Tax', body: 'A house where everyone is a full-time student doesn’t pay it.', url: 'https://www.gov.uk/council-tax/discounts-for-full-time-students', icon: 'home-outline' },
    { title: 'Help with health costs', body: 'The NHS Low Income Scheme can cover prescriptions, dentist and glasses.', url: 'https://www.nhsbsa.nhs.uk/nhs-low-income-scheme', icon: 'medkit-outline' },
    { title: 'TV Licence', body: 'Only needed for live TV or BBC iPlayer. If you don’t watch those, you can tell them and pay nothing.', url: 'https://www.tvlicensing.co.uk/student', icon: 'tv-outline' },
  ];
}

export function topicLinks(key: TopicKey, opts: { home?: HomeNation; university?: string }): MoneyLink[] {
  if (key === 'finance') return financeLinks(opts.home);
  if (key === 'help') return helpLinks(opts.university);
  return TOPICS[key].links;
}
