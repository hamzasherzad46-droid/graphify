import type { Area } from './routines';
import type { Signed } from './signoff';
import type { SourceId } from './sources';

/** What to do when someone says yes. Exercises are never shown after any of these. */
export type Outcome = 'emergency' | 'urgent' | 'gp';

export interface CheckStep {
  outcome: Outcome;
  question: string;
  signs: string[];
}

export interface SafetyCheck extends Signed {
  area: Area;
  steps: CheckStep[];
  sources: SourceId[];
}

const CHEST = 'Chest pain, or pain spreading to your arm, neck or jaw';

/**
 * Asked every time, before any exercise for that area. The most serious signs come first.
 * Wording follows the NHS page for each area.
 */
export const SAFETY_CHECKS: readonly SafetyCheck[] = [
  {
    area: 'back',
    steps: [
      {
        outcome: 'emergency',
        question: 'Do you have any of these with your back pain?',
        signs: [
          'Pain, tingling, weakness or numbness in both legs',
          'Loss of feeling around your genitals or bottom, or during sex',
          'Trouble peeing, or losing control of your bladder or bowels',
          'Chest pain',
          'It started after a serious accident',
        ],
      },
      {
        outcome: 'urgent',
        question: 'Do you have any of these today?',
        signs: [
          'You feel hot, cold, shivery or unwell',
          'Severe pain that came on suddenly, or is getting worse quickly',
          'You’ve lost weight without trying to',
          'A lump or swelling, or your back has changed shape',
        ],
      },
    ],
    sources: ['nhsBack'],
    signOff: null,
  },
  {
    area: 'neck',
    steps: [
      {
        outcome: 'emergency',
        question: 'Do you have any of these with your neck pain?',
        signs: [
          CHEST,
          'You can’t look at bright lights',
          'A high temperature, a very bad headache, or feeling confused',
          'A rash that doesn’t fade when you press it',
          'It started after a serious accident or a fall',
        ],
      },
      {
        outcome: 'gp',
        question: 'Do you have either of these?',
        signs: ['Pins and needles', 'A cold arm'],
      },
    ],
    sources: ['nhsNeck', 'nhsMeningitis', 'nhsChestPain'],
    signOff: null,
  },
  {
    area: 'shoulders',
    steps: [
      {
        outcome: 'emergency',
        question: 'Do you have either of these with your shoulder pain?',
        signs: [CHEST, 'Feeling sweaty, sick, light-headed or short of breath'],
      },
      {
        outcome: 'urgent',
        question: 'Do you have any of these?',
        signs: [
          'Sudden or very bad pain, or you can’t move your arm',
          'Your arm or shoulder has changed shape or is badly swollen',
          'Pins and needles that don’t go away, or no feeling',
          'It feels hot or cold to touch, or you feel feverish',
          'It started after a fall or an injury',
        ],
      },
    ],
    sources: ['nhsShoulder', 'nhsChestPain'],
    signOff: null,
  },
  {
    area: 'hips',
    steps: [
      {
        outcome: 'emergency',
        question: 'Do you have any of these with your hip pain?',
        signs: [
          'Severe pain after a fall or injury',
          'You can’t walk or put weight on your leg',
          'Tingling or loss of feeling in your hip or leg after an injury',
          'Chest pain',
        ],
      },
      {
        outcome: 'urgent',
        question: 'Do you have any of these?',
        signs: [
          'Severe pain that started suddenly',
          'Your hip is swollen and feels hot',
          'The skin around your hip has changed colour',
          'You feel unwell, hot or shivery',
        ],
      },
    ],
    sources: ['nhsHip'],
    signOff: null,
  },
  {
    area: 'knees',
    steps: [
      {
        outcome: 'urgent',
        question: 'Do you have any of these with your knee pain?',
        signs: [
          'Your knee is very painful',
          'You can’t move it or put any weight on it',
          'It’s badly swollen or has changed shape',
          'It locks, gives way or clicks painfully',
          'It’s red or hot, and you feel hot or shivery',
        ],
      },
    ],
    sources: ['nhsKnee'],
    signOff: null,
  },
  {
    area: 'hands',
    steps: [
      {
        outcome: 'urgent',
        question: 'Do you have any of these with your hand pain?',
        signs: [
          'The pain is severe, or makes you feel faint or sick',
          'You heard a snap or pop when it was injured',
          'You can’t move your fingers or hold things',
          'Your hand has changed shape or colour, or lost feeling',
          'You feel hot, cold or shivery',
        ],
      },
    ],
    sources: ['nhsFinger'],
    signOff: null,
  },
];

export const checkFor = (area: Area): SafetyCheck =>
  SAFETY_CHECKS.find((check) => check.area === area)!;

export const OUTCOMES: Record<
  Outcome,
  { title: string; text: string[]; call: { label: string; number: string } }
> = {
  emergency: {
    title: 'Call 999 or go to A&E now',
    text: [
      'This needs checking today. Please don’t exercise.',
      'Don’t drive yourself. Ask someone to take you, and bring any medicines you use.',
    ],
    call: { label: 'Call 999', number: '999' },
  },
  urgent: {
    title: 'Get medical advice today',
    text: [
      'Please don’t exercise until this has been checked.',
      'Call 111, or ask your GP for an urgent appointment. If you feel very unwell, call 999.',
    ],
    call: { label: 'Call 111', number: '111' },
  },
  gp: {
    title: 'See your GP first',
    text: [
      'Please don’t exercise your neck until a GP has checked this.',
      'If it gets worse, or you can’t get an appointment, call 111.',
    ],
    call: { label: 'Call 111', number: '111' },
  },
};

/** On every exercise screen. */
export const STOP_LINE = 'Stop if you feel dizzy, unwell or a sharp pain. Call 999 for chest pain.';

export const READY_LIST = [
  'A clear space, with no rugs or wires',
  'A sturdy chair, with no wheels',
  'Shoes that fit well and grip',
];
