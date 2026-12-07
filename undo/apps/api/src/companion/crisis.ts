import type { CrisisResourceDto } from '@undo/shared';

/**
 * Signs that someone may be thinking about suicide or self-harm, or is in danger. Deliberately
 * broad: showing support numbers to someone who didn't need them costs little; missing someone who
 * did costs a lot. The model also follows the crisis protocol and a second check runs on each
 * message (see service.ts), because no word list catches everything.
 */
const SIGNALS: RegExp[] = [
  /\bsuicid(e|al)\b/,
  /\bkill(ing)? my ?self\b/,
  /\bkms\b/,
  /\b(end|ending|take|taking) my (own )?life\b/,
  /\b(end|ending) it all\b/,
  /\b(want|wanna|going|ready) to die\b/,
  /\bwish i (was|were|had) (dead|never been born)\b/,
  /\bbetter off dead\b/,
  /\bbetter off without me\b/,
  /\bdon'?t want to (live|be alive|be here|wake up)\b/,
  /\bno (reason|point) (to|in) (live|living|going on|being alive)\b/,
  /\bcan'?t go on\b/,
  /\bself[- ]?harm(ing)?\b/,
  /\b(hurt|hurting|harm|harming|cut|cutting|burn|burning) my ?self\b/,
  /\boverdos(e|ed|ing)\b/,
  /\b(take|taking|took|swallow|swallowed) (all )?(of )?(my|the) (pills|tablets)\b/,
  /\b(i'?m|i am) (not safe|in danger)\b/,
  /\b(he|she|they) (hits|beats|hurts|chokes) me\b/,
];

export function hasCrisisSignals(text: string): boolean {
  const t = text.toLowerCase().replace(/[‘’`]/g, "'").replace(/\s+/g, ' ');
  return SIGNALS.some((re) => re.test(t));
}

const ANYWHERE: CrisisResourceDto[] = [
  { name: 'Emergency services', detail: 'If you might act on these thoughts or you are in danger, call your local emergency number now.' },
  {
    name: 'Find a Helpline',
    detail: 'Free, confidential helplines in your country, by phone, text or chat.',
    url: 'https://findahelpline.com',
  },
];

/** Support services by country (ISO 3166 code). Others get the general list. */
const BY_COUNTRY: Record<string, CrisisResourceDto[]> = {
  GB: [
    { name: 'Emergency', detail: 'If you are in danger or might act on these thoughts now.', call: '999' },
    { name: 'Samaritans', detail: 'Free, any time, day or night, to talk about anything.', call: '116123' },
    { name: 'Shout', detail: 'Free, confidential text support, any time.', text: { to: '85258', body: 'SHOUT' } },
    { name: 'NHS 111', detail: 'Urgent help when it isn’t an emergency.', call: '111' },
  ],
  IE: [
    { name: 'Emergency', detail: 'If you are in danger or might act on these thoughts now.', call: '112' },
    { name: 'Samaritans', detail: 'Free, any time, day or night, to talk about anything.', call: '116123' },
  ],
  US: [
    { name: 'Emergency', detail: 'If you are in danger or might act on these thoughts now.', call: '911' },
    { name: '988 Suicide & Crisis Lifeline', detail: 'Call or text 988, any time.', call: '988', text: { to: '988' } },
  ],
  CA: [
    { name: 'Emergency', detail: 'If you are in danger or might act on these thoughts now.', call: '911' },
    { name: '9-8-8 Suicide Crisis Helpline', detail: 'Call or text 988, any time.', call: '988', text: { to: '988' } },
  ],
  AU: [
    { name: 'Emergency', detail: 'If you are in danger or might act on these thoughts now.', call: '000' },
    { name: 'Lifeline', detail: 'Crisis support, any time.', call: '131114' },
  ],
  NZ: [
    { name: 'Emergency', detail: 'If you are in danger or might act on these thoughts now.', call: '111' },
    { name: 'Need to talk?', detail: 'Free call or text 1737, any time.', call: '1737', text: { to: '1737' } },
  ],
};

export function crisisResources(countryCode: string | null | undefined): CrisisResourceDto[] {
  const local = countryCode ? BY_COUNTRY[countryCode.toUpperCase()] : undefined;
  return local ? [...local, ANYWHERE[1]!] : ANYWHERE;
}
