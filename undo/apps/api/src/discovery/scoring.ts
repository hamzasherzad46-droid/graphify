import { interestLabel, INTENT_TAGS, LANGUAGES, type IntentTag } from '@undo/shared';

export interface ScoringSubject {
  intents: IntentTag[];
  languages: string[];
  interests: string[];
}

export interface ScoringCandidate extends ScoringSubject {
  km: number | null;
  maxDistanceKm: number;
  lastActiveAt: Date;
}

export interface Score {
  score: number;
  reasons: string[];
  sharedInterests: string[];
}

const INTENT_REASONS: Record<IntentTag, string> = {
  relationship: 'You’re both looking for a relationship',
  casual: 'You’re both up for something casual',
  friends: 'You’re both looking for friends',
};

const languageNames = new Map(LANGUAGES.map((l) => [l.code, l.name]));

/**
 * Compatibility score. Every signal is something both people chose to share; nothing about
 * appearance is used, and nobody can pay to change it. Weights are documented in
 * docs/01-product-analysis.md and the app's "How this works" sheet.
 */
export function scoreCandidate(me: ScoringSubject, c: ScoringCandidate, now = Date.now()): Score {
  const mine = new Set(me.interests);
  const sharedInterests = c.interests.filter((i) => mine.has(i));
  const sharedLanguages = c.languages.filter((l) => me.languages.includes(l));
  // Everyone shown shares at least one tag; sharing all of them counts most.
  const sharedIntents = INTENT_TAGS.filter((t) => me.intents.includes(t) && c.intents.includes(t));
  const allIntents = INTENT_TAGS.filter((t) => me.intents.includes(t) || c.intents.includes(t));
  const ageMs = now - c.lastActiveAt.getTime();

  let score = 0;
  score += (sharedInterests.length / Math.max(1, Math.min(me.interests.length, c.interests.length))) * 3;
  if (sharedLanguages.length > 0) score += 1;
  score += 1.5 * (sharedIntents.length / Math.max(1, allIntents.length));
  if (c.km !== null) score += Math.max(0, 1 - c.km / Math.max(1, c.maxDistanceKm));
  else score += 0.5; // same town (the only way a location-less match passes the filters)
  if (ageMs < 24 * 3600_000) score += 0.75;
  else if (ageMs < 7 * 24 * 3600_000) score += 0.4;

  const reasons: string[] = [];
  if (sharedInterests.length > 0) {
    reasons.push(`You both like ${joinNatural(sharedInterests.slice(0, 3).map((s) => interestLabel(s).toLowerCase()))}`);
  }
  if (sharedIntents[0]) reasons.push(INTENT_REASONS[sharedIntents[0]]);
  if (sharedLanguages.length > 0) {
    reasons.push(`You both speak ${languageNames.get(sharedLanguages[0]!) ?? sharedLanguages[0]}`);
  }
  return { score, reasons: reasons.slice(0, 3), sharedInterests };
}

function joinNatural(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
