import type { Feature } from '../config';
import { ALERTS } from '../content/alerts';
import { GUIDES } from '../content/guides';
import { LESSONS } from '../content/lessons';
import { MOVES } from '../content/moves';
import { CANT_GET_UP, FALLS_CHECKS, GETTING_UP, PAGES } from '../content/pages';
import { PHOTO_CREDITS } from '../content/photos';
import { AREAS, ROUTINES } from '../content/routines';
import { SAFETY_CHECKS } from '../content/safety';
import { isApproved, isOverdue, type Signed } from '../content/signoff';

export interface Blocker {
  who: 'Physiotherapist' | 'GP, nurse or pharmacist' | 'Someone with the device' | 'Editor' | 'Photos' | 'Setup';
  what: string;
}

export interface Settings {
  supabaseUrl: string;
  supabaseKey: string;
  isOn: (feature: Feature) => boolean;
  now?: Date;
}

const REGISTERED = ['physiotherapist', 'GP', 'nurse', 'pharmacist'];

/** Everything still standing between this build and the public. Release builds hide what isn't approved. */
export const blockers = ({ supabaseUrl, supabaseKey, isOn, now = new Date() }: Settings): Blocker[] => {
  const found: Blocker[] = [];
  const on = (item: { feature?: Feature }) => !item.feature || isOn(item.feature);
  const check = (who: Blocker['who'], what: string, item: Signed): void => {
    const by = item.signOff;
    if (!isApproved(item)) found.push({ who, what: `${what}: not approved` });
    else if (isOverdue(item, now)) found.push({ who, what: `${what}: approved over a year ago` });
    else if (by && who === 'Physiotherapist' && by.role !== 'physiotherapist')
      found.push({ who, what: `${what}: approved by someone who isn’t a physiotherapist` });
    else if (by && REGISTERED.includes(by.role) && !by.registration)
      found.push({ who, what: `${what}: no registration number for ${by.name}` });
    else if (by && who === 'GP, nurse or pharmacist' && by.role === 'editor')
      found.push({ who, what: `${what}: approved by an editor, not a clinician` });
  };

  for (const move of MOVES) {
    check('Physiotherapist', `Movement “${move.name}”`, move);
    if (!move.photo) found.push({ who: 'Photos', what: `“${move.name}” needs a photo of an older person doing it` });
  }
  const routines = ROUTINES.filter(on);
  for (const routine of routines) check('Physiotherapist', `Session “${routine.name}”`, routine);
  for (const area of AREAS)
    if (!routines.some((routine) => routine.area === area.id))
      found.push({ who: 'Physiotherapist', what: `${area.name}: there are no movements yet` });
  for (const safety of SAFETY_CHECKS) check('GP, nurse or pharmacist', `Safety questions: ${safety.area}`, safety);
  for (const page of PAGES.filter(on)) check('GP, nurse or pharmacist', `Page “${page.title}”`, page);
  check('Physiotherapist', `“${GETTING_UP.title}”`, GETTING_UP);
  check('GP, nurse or pharmacist', `“${CANT_GET_UP.title}”`, CANT_GET_UP);
  check('Physiotherapist', 'Home check and check-ups', FALLS_CHECKS);

  for (const guide of GUIDES)
    if (!guide.checked) found.push({ who: 'Someone with the device', what: `Guide “${guide.title}” (${guide.device}): not tried on a real one` });
    else check('Editor', `Guide “${guide.title}” (${guide.device})`, guide);
  if (isOn('aiExplained')) for (const lesson of LESSONS) check('Editor', `Lesson “${lesson.title}”`, lesson);
  if (isOn('scamAlerts'))
    for (const alert of ALERTS.filter((a) => !a.writtenBy))
      found.push({ who: 'Editor', what: `Alert “${alert.title}”: a person has to write it from the official source` });

  for (const [photo, credit] of Object.entries(PHOTO_CREDITS))
    if (!credit) found.push({ who: 'Photos', what: `The “${photo}” photo: licence not confirmed` });

  if (!/^https:\/\/\S+$/.test(supabaseUrl)) found.push({ who: 'Setup', what: 'EXPO_PUBLIC_SUPABASE_URL isn’t set' });
  if (!supabaseKey) found.push({ who: 'Setup', what: 'EXPO_PUBLIC_SUPABASE_KEY isn’t set' });
  // The app is public, so a secret key in it would open the whole database.
  if (/^sb_secret_/.test(supabaseKey) || isServiceRole(supabaseKey))
    found.push({ who: 'Setup', what: 'EXPO_PUBLIC_SUPABASE_KEY is a secret key. Use the publishable one' });
  return found;
};

const isServiceRole = (key: string): boolean => {
  try {
    return JSON.parse(atob(key.split('.')[1] ?? '')).role === 'service_role';
  } catch {
    return false;
  }
};
