/**
 * Flatmate matching. Runs on-device: a transparent score out of 100 with the reasons behind it,
 * so students can see why someone is a good fit rather than trusting a black box.
 */
import type { FlatmateListing, Lifestyle, MyFlatmateProfile } from '@/data/types';

export const AREAS = ['Near campus', 'Student quarter', 'City centre', 'Suburbs'];
export const FLATMATE_TAGS = [
  'Cooks a lot',
  'Vegetarian',
  'Gym',
  'Football',
  'Gaming',
  'Music',
  'Reads a lot',
  'Board games',
  'Nights out',
  'Early starts',
  'Shift work',
  'Postgrad',
  'Plants',
  'Baking',
  'Yoga',
  'Cycling',
];
export const TIDINESS = ['Relaxed', 'Tidy', 'Very tidy'] as const;

export interface Match {
  score: number; // 0-100
  good: string[];
  clashes: string[];
}

const VIBES = ['Quiet', 'Balanced', 'Social'];
const GUESTS = ['Rarely', 'Sometimes', 'Often'];

export const priceLabel = (l: Pick<FlatmateListing, 'kind' | 'budgetMin' | 'budgetMax'>) =>
  l.kind === 'room' || l.budgetMin === l.budgetMax ? `£${l.budgetMax} pw` : `£${l.budgetMin}–${l.budgetMax} pw`;

export const moveInLabel = (iso: string) => {
  const d = new Date(iso);
  const days = Math.round((d.getTime() - Date.now()) / 86400000);
  if (days <= 7) return 'Move in now';
  return `From ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
};

function lifestyleScore(a: Lifestyle, b: Lifestyle, good: string[], clashes: string[]): number {
  let pts = 0;
  // Sleep (10)
  if (a.sleep === b.sleep) {
    pts += 10;
    if (a.sleep !== 'Flexible') good.push(a.sleep === 'Early bird' ? 'Both early birds' : 'Both night owls');
  } else if (a.sleep === 'Flexible' || b.sleep === 'Flexible') pts += 7;
  else clashes.push(b.sleep === 'Night owl' ? 'They’re a night owl' : 'They’re an early bird');
  // Social vibe (12)
  const v = Math.abs(VIBES.indexOf(a.vibe) - VIBES.indexOf(b.vibe));
  if (v === 0) {
    pts += 12;
    good.push(a.vibe === 'Balanced' ? 'Same social balance' : `Both like a ${a.vibe.toLowerCase()} home`);
  } else if (v === 1) pts += 6;
  else clashes.push(b.vibe === 'Social' ? 'Wants a much more social house' : 'Wants a much quieter house');
  // Tidiness (12)
  const t = Math.abs(a.tidiness - b.tidiness);
  if (t === 0) {
    pts += 12;
    good.push('Same standard of tidy');
  } else if (t === 1) pts += 6;
  else clashes.push(b.tidiness > a.tidiness ? 'Much tidier than you' : 'More relaxed about mess');
  // Guests (6)
  const g = Math.abs(GUESTS.indexOf(a.guests) - GUESTS.indexOf(b.guests));
  pts += g === 0 ? 6 : g === 1 ? 3 : 0;
  if (g === 2) clashes.push(b.guests === 'Often' ? 'Has guests over often' : 'Rarely has guests');
  // Deal-breakers
  if (a.smoker !== b.smoker) {
    pts -= 8;
    clashes.push(b.smoker ? 'Smokes' : 'Prefers a non-smoker');
  }
  if (a.pets !== b.pets) {
    if (b.pets) clashes.push('Has a pet');
  } else if (a.pets) good.push('Both pet lovers');
  return Math.max(0, pts); // out of 40
}

export function matchScore(me: MyFlatmateProfile, them: FlatmateListing): Match {
  const good: string[] = [];
  const clashes: string[] = [];
  let pts = 0;

  // Budget (30): how much of their range sits inside yours.
  const lo = Math.max(me.budgetMin, them.budgetMin);
  const hi = Math.min(me.budgetMax, them.budgetMax);
  if (hi >= lo) {
    pts += 30;
    good.push(them.kind === 'room' ? `Rent fits your budget` : `Budgets overlap (£${lo}–${hi})`);
  } else {
    const gap = lo - hi;
    const pct = gap / Math.max(1, me.budgetMax);
    if (pct <= 0.1) pts += 18;
    else if (pct <= 0.2) pts += 8;
    clashes.push(them.budgetMin > me.budgetMax ? `£${gap} pw over your budget` : `Budget is £${gap} pw lower than yours`);
  }

  // Area (15)
  const shared = them.areas.filter((a) => me.areas.includes(a));
  if (shared.length) {
    pts += 15;
    good.push(`Both want ${shared[0].toLowerCase()}`);
  } else clashes.push(`Looking in ${them.areas.join(' or ').toLowerCase()}`);

  // Move-in (15)
  const days = Math.abs(new Date(me.moveIn).getTime() - new Date(them.moveIn).getTime()) / 86400000;
  if (days <= 21) {
    pts += 15;
    good.push('Same move-in time');
  } else if (days <= 60) pts += 7;
  else clashes.push('Different move-in dates');

  pts += lifestyleScore(me.lifestyle, them.lifestyle, good, clashes);

  const sharedTags = them.tags.filter((t) => me.tags.includes(t));
  if (sharedTags.length) good.push(`You both picked ${sharedTags.slice(0, 2).join(' and ').toLowerCase()}`);

  return { score: Math.max(0, Math.min(100, Math.round(pts))), good, clashes };
}

export const matchTone = (score: number) => (score >= 75 ? 'Great match' : score >= 55 ? 'Good match' : score >= 35 ? 'Some overlap' : 'Low match');
