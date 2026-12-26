/**
 * Where each photo in the app came from, and what allows us to use it.
 * Real photographs only, with the permission of the people in them.
 * Null means nobody has confirmed it yet, and that stops a release.
 */
export const PHOTO_CREDITS: Record<'walking' | 'park' | 'liftOneFoot' | 'garden' | 'tablet', string | null> = {
  walking: null,
  park: null,
  liftOneFoot: null,
  garden: null,
  tablet: null,
};
