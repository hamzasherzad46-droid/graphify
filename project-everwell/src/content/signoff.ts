import { PREVIEW } from '../config';

/** Who approved a piece of content. `null` means nobody has, so release builds hide it. */
export interface SignOff {
  name: string;
  role: 'physiotherapist' | 'GP' | 'nurse' | 'pharmacist' | 'editor';
  /** HCPC, GMC, NMC or GPhC number. Editors leave it out. */
  registration?: string;
  /** ISO date. Content is rechecked at least once a year. */
  date: string;
}

export interface Signed {
  signOff: SignOff | null;
}

export const isApproved = (item: Signed): boolean => item.signOff !== null;

/** Release builds only ever see approved content. */
export const canShow = (item: Signed, preview: boolean = PREVIEW): boolean =>
  preview || isApproved(item);

export const shown = <T extends Signed>(items: readonly T[], preview: boolean = PREVIEW): T[] =>
  items.filter((item) => canShow(item, preview));

const YEAR = 365 * 24 * 60 * 60 * 1000;

export const isOverdue = (item: Signed, now: Date = new Date()): boolean =>
  item.signOff !== null && now.getTime() - new Date(item.signOff.date).getTime() > YEAR;
