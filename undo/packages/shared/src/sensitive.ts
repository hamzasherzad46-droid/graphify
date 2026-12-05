/**
 * Optional, consented ethnicity and skin tone (docs/01-product-analysis.md, "Ethnicity and
 * skin-tone preferences"). Used for one thing only: filtering, when the person searching has set
 * a preference and the person searched has chosen to share a value. Never inferred, never shown
 * to anyone, never used for ranking, the discovery range, advertising, analytics or AI.
 */

/**
 * The five high-level ethnic groups of the 2021 Census of England and Wales (Office for National
 * Statistics). Only the high-level group is collected: it is all the filter needs.
 */
export const ETHNIC_GROUPS = ['asian', 'black', 'mixed', 'white', 'other'] as const;
export type EthnicGroup = (typeof ETHNIC_GROUPS)[number];

export const ETHNIC_GROUP_LABELS: Record<EthnicGroup, string> = {
  asian: 'Asian, Asian British or Asian Welsh',
  black: 'Black, Black British, Black Welsh, Caribbean or African',
  mixed: 'Mixed or Multiple ethnic groups',
  white: 'White',
  other: 'Other ethnic group',
};

/** The census tick-boxes under each group, so people can find where they belong. */
export const ETHNIC_GROUP_EXAMPLES: Record<EthnicGroup, string> = {
  asian: 'Bangladeshi, Chinese, Indian, Pakistani or any other Asian background',
  black: 'African, Caribbean or any other Black background',
  mixed: 'White and Asian, White and Black African, White and Black Caribbean, or any other mixed background',
  white: 'English, Welsh, Scottish, Northern Irish or British; Irish; Gypsy or Irish Traveller; Roma; or any other White background',
  other: 'Arab or any other ethnic group',
};

/** The Monk Skin Tone Scale: ten tones, 1 the lightest and 10 the deepest. */
export const SKIN_TONES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type SkinTone = (typeof SKIN_TONES)[number];

/** The published sRGB colours of the ten Monk tones. */
export const MONK_TONE_COLOURS: Record<SkinTone, string> = {
  1: '#F6EDE4',
  2: '#F3E7DB',
  3: '#F7EAD0',
  4: '#EADABA',
  5: '#D7BD96',
  6: '#A07E56',
  7: '#825C43',
  8: '#604134',
  9: '#3A312A',
  10: '#292420',
};

/** The scale is licensed CC BY 4.0, which asks for this credit wherever it is shown. */
export const MONK_SCALE_CREDIT = 'Skin tones from the Monk Skin Tone Scale by Dr. Ellis Monk and Google, licensed CC BY 4.0.';

/** At most this many groups can describe one person (for example someone of mixed heritage). */
export const MAX_OWN_ETHNIC_GROUPS = 2;

/** Bump when the wording below changes in a way people must agree to again. */
export const SENSITIVE_CONSENT_VERSION = '2026-12-05';

/** Shown in full before anyone agrees, and recorded by version (UK GDPR Art. 7(1), Art. 9(2)(a)). */
export const SENSITIVE_CONSENT_POINTS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: 'What',
    body: 'The ethnic group and skin tone you choose to share, and the ones you’d like to see. Groups are the five used by the UK census; skin tones are the ten of the Monk scale.',
  },
  {
    title: 'Why',
    body: 'Only to filter who you see and who sees you. If you share nothing about yourself, nobody’s filter can hide you.',
  },
  {
    title: 'Never',
    body: 'Shown on your profile or to anyone else, used to rank people or set anyone’s discovery range, used for advertising, or guessed from your photos.',
  },
  {
    title: 'Fairness checks',
    body: 'We count, only in groups of at least 50 people, how discovery ranges are spread across ethnic groups, to check discovery treats everyone fairly. Nobody is named in these counts.',
  },
  {
    title: 'How it’s kept',
    body: 'As codes that can’t be read from a copy of our database without a separate secret key.',
  },
  {
    title: 'Your choice',
    body: 'Everything in UNDO works without this. You can change it or withdraw at any time, and what you shared is deleted straight away.',
  },
];

export const SENSITIVE_CONSENT_STATEMENT =
  'I give my explicit consent for UNDO to use the ethnicity and skin tone details I choose to share, as described above.';
