/**
 * Two switches decide what a build shows.
 *
 * EXPO_PUBLIC_MODE=preview  shows content nobody has signed off yet, marked as a draft.
 * Anything else is a release build: unsigned health content, guides and alerts are hidden.
 *
 * EXPO_PUBLIC_RELEASE=1|2|3 follows the build order in the product spec.
 */
export const PREVIEW = process.env.EXPO_PUBLIC_MODE === 'preview';

const wanted = Number(process.env.EXPO_PUBLIC_RELEASE ?? (PREVIEW ? 3 : 1));
export const RELEASE: number = wanted === 2 || wanted === 3 ? wanted : 1;

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

export const PRICE = '£7.99';
export const SUBSCRIPTION_ID = 'everwell_monthly';

const FEATURES = {
  boneHealth: 2,
  painDiary: 2,
  pacing: 2,
  namesFaces: 2,
  moreGames: 2,
  aiExplained: 2,
  isThisReal: 2,
  scamAlerts: 2,
  stuckHelp: 3,
} as const;

export type Feature = keyof typeof FEATURES;

export const isOn = (feature: Feature): boolean => RELEASE >= FEATURES[feature];
