import { addDays, dayKey } from '../lib/dates';
import { emptyState, type State } from './types';

/** Made-up answers, so a preview can be looked round without filling anything in. Preview builds only. */
export const exampleState = (now: Date): State => {
  const ago = (days: number) => addDays(now, -days).toISOString();
  return {
    ...emptyState(),
    setupDone: true,
    name: 'Margaret',
    contact: { name: 'Sarah', phone: '07700 900123' },
    device: 'iphone',
    healthConsent: true,
    health: { aches: ['neck'], canStand: true, fallen: false, osteoporosis: false, avoid: [] },
    gpNoticeSeen: true,
    sessions: [
      { id: 'e1', routine: 'stretch', at: ago(2), level: 1, finished: true, feel: 'better', next: 'same' },
      { id: 'e2', routine: 'neck', at: ago(1), level: 1, finished: true, feel: 'better', next: 'same' },
    ],
    notes: [
      { id: 'n1', text: 'My reading glasses are in the blue tin by the bed.', at: ago(24) },
      { id: 'n2', text: 'I parked on Level 3, near the lift.', at: ago(4) },
      { id: 'n3', text: 'My spare key is with Jean.', at: ago(2) },
    ],
    people: [
      { id: 'p1', name: 'Jean', fact: 'Your neighbour. She has your spare key.', photo: 'example:garden', box: 0, due: dayKey(now) },
      { id: 'p2', name: 'Bill and Tom', fact: 'From the walking group on Thursdays.', photo: 'example:walking', box: 0, due: dayKey(now) },
    ],
    pain: [
      { id: 'd1', at: ago(6), feeling: 'moderate', note: 'Neck stiff after gardening.' },
      { id: 'd2', at: ago(3), feeling: 'mild', note: '' },
    ],
  };
};
