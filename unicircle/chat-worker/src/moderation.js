/**
 * Keeps objectionable words out of UniCircle, as Apple asks of apps where people post and chat.
 *
 * - Names, courses and flatmate listings (what other students see) can't contain swearing, sexual
 *   words or slurs: the change is refused with a friendly message.
 * - Private messages may swear, but slurs are starred out before anyone sees them.
 *
 * The words come from the `obscenity` package, which also catches spellings like "sh1t". The app
 * shares the sorting in ../../src/lib/moderation-words.json, so it can warn before anything is sent.
 */
import { DataSet, RegExpMatcher, TextCensor, asteriskCensorStrategy, englishDataset, englishRecommendedTransformers } from 'obscenity';
import WORDS from '../../src/lib/moderation-words.json';

const notSlur = new Set([...WORDS.swearing, ...WORDS.sexual]);
const build = (keep) => {
  const set = new DataSet().addAll(englishDataset).removePhrasesIf((p) => !keep(p.metadata?.originalWord || ''));
  const { blacklistedTerms, whitelistedTerms } = set.build();
  return new RegExpMatcher({ blacklistedTerms, whitelistedTerms: [...whitelistedTerms, ...WORDS.allowed], ...englishRecommendedTransformers });
};
const anything = build(() => true);
const slurs = build((w) => !notSlur.has(w));
const censor = new TextCensor().setStrategy(asteriskCensorStrategy());

/** True if text others will see on a profile or listing has a word that isn't allowed. */
export function notAllowed(text) {
  return typeof text === 'string' && !!text && anything.hasMatch(text);
}

/** Every string inside a value (a flatmate listing is an object of strings and lists). */
export function anyNotAllowed(value, depth = 0) {
  if (typeof value === 'string') return notAllowed(value);
  if (!value || typeof value !== 'object' || depth > 4) return false;
  return Object.values(value).some((v) => anyNotAllowed(v, depth + 1));
}

/** A message with slurs starred out. */
export function withoutSlurs(text) {
  const found = slurs.getAllMatches(text);
  return found.length ? censor.applyTo(text, found) : text;
}
