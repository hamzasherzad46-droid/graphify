/** The part of a phone's voice list that matters here. */
export interface PhoneVoice {
  identifier: string;
  name: string;
  language: string;
  quality?: string;
}

/**
 * British men's voices, best first, as iPhones, Android phones and browsers name them.
 * Android's come in pairs. The "-network" ones send every word to Google, so they're never used.
 */
const MEN = [
  /^(Jamie|Malcolm)\b/,
  /^Oliver\b/,
  /^Daniel\b/,
  /^Arthur\b/,
  /^en-gb-x-rjs-local$/i,
  /^en-gb-x-gbd-local$/i,
  /^en-gb-x-gbb-local$/i,
  /^Microsoft (Ryan|Thomas)\b/,
  /^Google UK English Male$/,
  /^Microsoft George\b/,
];

/** How natural it sounds. An iPhone's best voices are a free download, and only say so in their identifier. */
const nature = ({ identifier, name, quality }: PhoneVoice): number => {
  const words = `${identifier} ${name} ${quality ?? ''}`.toLowerCase();
  if (words.includes('premium') || words.includes('natural')) return 3;
  if (words.includes('enhanced')) return 2;
  return words.includes('super-compact') ? 0 : 1;
};

/** The warmest British man's voice on this phone, or nothing if it hasn't got one. */
export const pickVoice = (voices: PhoneVoice[]): string | undefined => {
  const found = voices.flatMap((voice) => {
    const place = MEN.findIndex((man) => man.test(voice.name));
    const british = /^en[-_]gb/i.test(voice.language);
    return british && place >= 0 ? [{ id: voice.identifier, place, nature: nature(voice) }] : [];
  });
  return found.sort((a, b) => b.nature - a.nature || a.place - b.place)[0]?.id;
};
