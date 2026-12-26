import type { Feature } from '../config';
import type { Kind } from './moves';
import type { Signed } from './signoff';

export type Area = 'neck' | 'shoulders' | 'back' | 'hips' | 'knees' | 'hands';

export const AREAS: readonly { id: Area; name: string; yours: string }[] = [
  { id: 'neck', name: 'Neck', yours: 'your neck' },
  { id: 'shoulders', name: 'Shoulders', yours: 'your shoulders' },
  { id: 'back', name: 'Back', yours: 'your back' },
  { id: 'hips', name: 'Hips', yours: 'your hips' },
  { id: 'knees', name: 'Knees', yours: 'your knees' },
  { id: 'hands', name: 'Hands', yours: 'your hands' },
];

export const areaById = (id: Area) => AREAS.find((area) => area.id === id)!;

export interface Routine extends Signed {
  id: string;
  name: string;
  about: string;
  /** The aching area it is for, or null for general sessions. */
  area: Area | null;
  /** What it counts towards in the week. */
  counts: Exclude<Kind, 'warmup'>[];
  /** In order. Seated moves come first, so they double as a warm-up. */
  moves: string[];
  feature?: Feature;
  /** Anything to have ready, besides the chair and shoes. */
  needs?: string;
  /** Shown between moves where the spec asks for a pause. */
  pause?: boolean;
}

/** Names say what the movements are, never that they treat anything. */
export const ROUTINES: readonly Routine[] = [
  {
    id: 'steady',
    name: 'Steady on your feet',
    about: 'Strength and balance',
    area: null,
    counts: ['strength', 'balance'],
    moves: [
      'seated-march',
      'ankle-stretch',
      'knee-straighten',
      'sit-to-stand',
      'one-foot',
      'heel-raises',
      'side-steps',
      'heel-to-toe',
      'cross-steps',
    ],
    signOff: null,
  },
  {
    id: 'stretch',
    name: 'An easy stretch',
    about: 'Loosening up, head to toe',
    area: null,
    counts: ['flexibility'],
    moves: [
      'shoulder-rolls',
      'neck-turn',
      'chest-stretch',
      'upper-twist',
      'ankle-stretch',
      'calf-stretch',
      'side-bend',
    ],
    signOff: null,
  },
  {
    id: 'neck',
    name: 'Gentle neck movements',
    about: 'Seated and slow, with a pause between each one',
    area: 'neck',
    counts: ['flexibility'],
    moves: ['shoulder-rolls', 'neck-turn', 'neck-tilt', 'chest-stretch', 'upper-twist'],
    pause: true,
    signOff: null,
  },
  {
    id: 'shoulders',
    name: 'Easy shoulder movements',
    about: 'Loosening, then a little strength',
    area: 'shoulders',
    counts: ['flexibility', 'strength'],
    moves: ['shoulder-rolls', 'chest-stretch', 'upper-twist', 'arm-curls', 'wall-press'],
    signOff: null,
  },
  {
    id: 'back',
    name: 'Easy back movements',
    about: 'Gentle stretches to keep you moving',
    area: 'back',
    counts: ['flexibility', 'strength'],
    moves: [
      'seated-march',
      'chest-stretch',
      'upper-twist',
      'knee-straighten',
      'sit-to-stand',
      'back-leg-lift',
      'side-bend',
    ],
    signOff: null,
  },
  {
    id: 'hips',
    name: 'Easy hip movements',
    about: 'Moving and strengthening',
    area: 'hips',
    counts: ['strength'],
    moves: [
      'seated-march',
      'knee-straighten',
      'ankle-stretch',
      'sit-to-stand',
      'side-leg-lift',
      'back-leg-lift',
      'mini-squat',
    ],
    signOff: null,
  },
  {
    id: 'knees',
    name: 'Easy knee movements',
    about: 'Moving and strengthening',
    area: 'knees',
    counts: ['strength'],
    moves: [
      'seated-march',
      'knee-straighten',
      'ankle-stretch',
      'sit-to-stand',
      'mini-squat',
      'calf-stretch',
      'step-up',
    ],
    signOff: null,
  },
  {
    id: 'hands',
    name: 'Easy hand movements',
    about: 'Fingers, thumbs and wrists',
    area: 'hands',
    counts: ['flexibility'],
    moves: ['wrist-turn', 'hand-lift', 'hand-wave', 'finger-fists', 'thumb-across', 'finger-squeeze'],
    needs: 'A table, and a small towel',
    signOff: null,
  },
  {
    id: 'bones',
    name: 'Stronger bones and muscles',
    about: 'Strength, with nothing high-impact',
    area: null,
    counts: ['strength'],
    moves: [
      'seated-march',
      'arm-curls',
      'knee-straighten',
      'sit-to-stand',
      'heel-raises',
      'wall-press',
      'mini-squat',
    ],
    feature: 'boneHealth',
    signOff: null,
  },
];

export const routineById = (id: string): Routine | undefined =>
  ROUTINES.find((routine) => routine.id === id);
