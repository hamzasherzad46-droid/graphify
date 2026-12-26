/**
 * Where each photo in the app came from, and what allows us to use it.
 * Real photographs only, with the permission of the people in them.
 * Null means nobody has confirmed it yet, and that stops a release.
 *
 * The Centre for Ageing Better's terms (December 2023) put its whole image library under CC0 1.0, for any use.
 * They ask that nobody in a photo is linked to a sensitive topic, or shown as backing something.
 * https://ageing-better.org.uk/sites/default/files/2023-12/image-library-terms-of-use-2023.pdf
 */
const ageingBetter = (reference: string): string => `CC0 1.0, Centre for Ageing Better image library, ${reference}`;

export const PHOTO_CREDITS = {
  tea: ageingBetter('RS12855'),
  band: ageingBetter('RS11108'),
  hoop: ageingBetter('RS12805'),
  river: ageingBetter('RS11209'),
  laptop: ageingBetter('RS12995'),
  screen: ageingBetter('RS14960'),
  door: ageingBetter('RS14553'),
  dogs: ageingBetter('RS11321'),
  liftOneFoot: null,
} satisfies Record<string, string | null>;
