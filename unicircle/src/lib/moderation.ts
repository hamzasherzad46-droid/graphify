/**
 * The same word check the chat server makes (chat-worker/src/moderation.js), so the app can say
 * straight away when a name, course or flatmate listing has a word that isn't allowed. The server
 * still checks everything itself.
 */
import type { RegExpMatcher as Matcher } from 'obscenity';
import WORDS from './moderation-words.json';

// The package's ES module entry only wraps its CommonJS build, which the web bundler can't unwrap, so
// load the CommonJS build directly.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DataSet, RegExpMatcher, englishDataset, englishRecommendedTransformers } = require('obscenity') as typeof import('obscenity');

let matcher: Matcher | null = null;

/** True if text other students will see has swearing, sexual words or slurs in it. */
export function notAllowed(text: string): boolean {
  if (!text.trim()) return false;
  if (!matcher) {
    const { blacklistedTerms, whitelistedTerms } = new DataSet<{ originalWord: string }>().addAll(englishDataset).build();
    matcher = new RegExpMatcher({ blacklistedTerms, whitelistedTerms: [...(whitelistedTerms ?? []), ...WORDS.allowed], ...englishRecommendedTransformers });
  }
  return matcher.hasMatch(text);
}

export const NOT_ALLOWED = 'That has a word that isn’t allowed on UniCircle. Keep it friendly.';
