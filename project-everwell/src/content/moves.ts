import type { Signed } from './signoff';
import type { SourceId } from './sources';

/** 0 seated, 1 standing with a worktop or chair for support, 2 standing. */
export type Level = 0 | 1 | 2;

export const LEVEL_NAMES: Record<Level, string> = {
  0: 'Seated',
  1: 'Standing, holding on',
  2: 'Standing',
};

/** What a move asks of the body. Used to hide moves that do not suit someone. */
export type Strain = 'bend' | 'twist' | 'impact' | 'lift' | 'neck' | 'step';

export type Kind = 'strength' | 'balance' | 'flexibility' | 'warmup';

export interface Move extends Signed {
  id: string;
  name: string;
  /** Read aloud and shown on screen. Written to work without a picture. */
  text: string;
  /** How much to do: a gentle amount, then the usual amount. */
  amount: { gentle: string; usual: string };
  level: Level;
  kind: Kind;
  strain: Strain[];
  sources: SourceId[];
  photo?: 'liftOneFoot';
}

/**
 * Wording follows the NHS pages named in `sources`, shortened for one screen each.
 * A physiotherapist has not approved any of it yet: every `signOff` is null.
 */
export const MOVES: readonly Move[] = [
  {
    id: 'shoulder-rolls',
    name: 'Roll your shoulders',
    text: 'Sit tall with your arms loose by your sides. Roll both shoulders slowly backwards, then forwards.',
    amount: { gentle: '3 times each way', usual: '5 times each way' },
    level: 0,
    kind: 'warmup',
    strain: [],
    sources: ['nhsWarmUp', 'nhsNeck'],
    signOff: null,
  },
  {
    id: 'neck-turn',
    name: 'Turn your head',
    text: 'Sit tall with your shoulders down. Slowly turn your head to the left, only as far as is comfortable. Hold for 5 seconds, come back to the middle, then turn to the right.',
    amount: { gentle: '2 times each side', usual: '3 times each side' },
    level: 0,
    kind: 'flexibility',
    strain: ['neck'],
    sources: ['nhsSitting', 'nhsFlexibility'],
    signOff: null,
  },
  {
    id: 'neck-tilt',
    name: 'Tilt your head',
    text: 'Sit tall and look straight ahead. Hold your left shoulder down with your right hand. Slowly tilt your head to the right for 5 seconds, then change sides.',
    amount: { gentle: '2 times each side', usual: '3 times each side' },
    level: 0,
    kind: 'flexibility',
    strain: ['neck'],
    sources: ['nhsFlexibility'],
    signOff: null,
  },
  {
    id: 'chest-stretch',
    name: 'Open your chest',
    text: 'Sit tall, away from the back of the chair. Pull your shoulders back and down, with your arms out to the sides. Gently push your chest forward and up, and hold for 5 seconds.',
    amount: { gentle: '3 times', usual: '5 times' },
    level: 0,
    kind: 'flexibility',
    strain: [],
    sources: ['nhsSitting'],
    signOff: null,
  },
  {
    id: 'upper-twist',
    name: 'Turn your upper body',
    text: 'Sit with your feet flat. Cross your arms and reach for your shoulders. Keep your hips still and turn to the left as far as is comfortable. Hold for 5 seconds, then turn to the right.',
    amount: { gentle: '3 times each side', usual: '5 times each side' },
    level: 0,
    kind: 'flexibility',
    strain: ['twist'],
    sources: ['nhsSitting'],
    signOff: null,
  },
  {
    id: 'seated-march',
    name: 'March in your chair',
    text: 'Sit tall and hold the sides of the chair. Lift one bent knee as far as is comfortable, then put your foot down slowly. Change legs.',
    amount: { gentle: '3 lifts each leg', usual: '5 lifts each leg' },
    level: 0,
    kind: 'strength',
    strain: [],
    sources: ['nhsSitting'],
    signOff: null,
  },
  {
    id: 'ankle-stretch',
    name: 'Stretch your ankles',
    text: 'Hold the side of the chair and straighten one leg, with your foot off the floor. Point your toes away from you, then back towards you. Change legs.',
    amount: { gentle: '5 times each foot', usual: '5 times each foot, then do it all again' },
    level: 0,
    kind: 'flexibility',
    strain: [],
    sources: ['nhsSitting'],
    signOff: null,
  },
  {
    id: 'knee-straighten',
    name: 'Straighten your knee',
    text: 'Sit up straight. Slowly raise one leg until it is straight. Squeeze the muscle above your knee for 5 seconds, then lower it. Change legs.',
    amount: { gentle: '3 times each leg', usual: '5 times each leg' },
    level: 0,
    kind: 'strength',
    strain: [],
    sources: ['nhsKneeExercises'],
    signOff: null,
  },
  {
    id: 'arm-curls',
    name: 'Bend your arms',
    text: 'Sit tall with a small, full water bottle in each hand. Keep your elbows by your sides. Slowly bend your arms to bring the bottles up to your shoulders, then lower them.',
    amount: { gentle: '5 times', usual: '5 times, rest, then 5 more' },
    level: 0,
    kind: 'strength',
    strain: ['lift'],
    sources: ['nhsStrength'],
    signOff: null,
  },
  {
    id: 'sit-to-stand',
    name: 'Stand up slowly',
    text: 'Sit on the edge of the chair with your feet hip-width apart. Lean slightly forward and stand up slowly, using your legs. Look ahead, not down. Then sit down slowly.',
    amount: { gentle: '3 times', usual: '5 times' },
    level: 1,
    kind: 'strength',
    strain: [],
    sources: ['nhsStrength'],
    signOff: null,
  },
  {
    id: 'mini-squat',
    name: 'Small knee bends',
    text: 'Rest your hands on the back of a sturdy chair. Keep your back straight and slowly bend your knees, as far as is comfortable. Then come up gently.',
    amount: { gentle: '3 times', usual: '5 times' },
    level: 1,
    kind: 'strength',
    strain: [],
    sources: ['nhsStrength'],
    signOff: null,
  },
  {
    id: 'heel-raises',
    name: 'Lift your heels',
    text: 'Rest your hands on the back of a sturdy chair. Slowly lift both heels off the floor, as far as is comfortable, then lower them.',
    amount: { gentle: '3 times', usual: '5 times' },
    level: 1,
    kind: 'strength',
    strain: [],
    sources: ['nhsStrength'],
    signOff: null,
  },
  {
    id: 'side-leg-lift',
    name: 'Lift your leg to the side',
    text: 'Rest your hands on the back of a sturdy chair. Keep your back straight and slowly lift one leg out to the side, then lower it. Change legs.',
    amount: { gentle: '3 lifts each leg', usual: '5 lifts each leg' },
    level: 1,
    kind: 'strength',
    strain: [],
    sources: ['nhsStrength'],
    signOff: null,
  },
  {
    id: 'back-leg-lift',
    name: 'Lift your leg behind you',
    text: 'Rest your hands on the back of a sturdy chair and stand tall. Lift one leg backwards, keeping it straight and your back still. Hold for up to 5 seconds, then change legs.',
    amount: { gentle: '3 times each leg', usual: '5 times each leg' },
    level: 1,
    kind: 'strength',
    strain: [],
    sources: ['nhsStrength'],
    signOff: null,
  },
  {
    id: 'wall-press',
    name: 'Press against the wall',
    text: 'Stand at arm’s length from a wall, with your hands flat on it at chest height. Keep your back straight and slowly bend your arms, then push back to the start.',
    amount: { gentle: '5 times', usual: '5 times, rest, then 5 more' },
    level: 1,
    kind: 'strength',
    strain: [],
    sources: ['nhsStrength'],
    signOff: null,
  },
  {
    id: 'calf-stretch',
    name: 'Stretch your calves',
    text: 'Put your hands on a wall. Bend your front leg and step the other leg back, keeping it straight with the heel on the floor. Hold, then change legs.',
    amount: { gentle: '2 times each side', usual: '3 times each side' },
    level: 1,
    kind: 'flexibility',
    strain: [],
    sources: ['nhsFlexibility'],
    signOff: null,
  },
  {
    id: 'one-foot',
    name: 'Lift one foot',
    text: 'Stand tall with a sturdy chair beside you. Lift one foot just off the floor, then lower it. Change feet.',
    amount: { gentle: '3 times each foot', usual: '3 times each foot, holding for 5 seconds' },
    level: 1,
    kind: 'balance',
    strain: [],
    sources: ['nhsBalance'],
    photo: 'liftOneFoot',
    signOff: null,
  },
  {
    id: 'side-steps',
    name: 'Step to the side',
    text: 'Stand facing a worktop or wall, with your feet together and your knees slightly bent. Step slowly to one side, then bring the other foot to join it.',
    amount: { gentle: '5 steps each way', usual: '10 steps each way' },
    level: 1,
    kind: 'balance',
    strain: [],
    sources: ['nhsBalance'],
    signOff: null,
  },
  {
    id: 'heel-to-toe',
    name: 'Walk heel to toe',
    text: 'Stand tall beside a wall. Put one heel on the floor right in front of your other toes, then do the same with the other foot. Look ahead, and touch the wall if you need to.',
    amount: { gentle: '5 steps', usual: '10 steps' },
    level: 2,
    kind: 'balance',
    strain: [],
    sources: ['nhsBalance'],
    signOff: null,
  },
  {
    id: 'cross-steps',
    name: 'Cross one foot over',
    text: 'Stand facing a wall with your fingers touching it. Step sideways by crossing one foot over the other, then bring the other foot to join it.',
    amount: { gentle: '3 steps each way', usual: '5 steps each way' },
    level: 2,
    kind: 'balance',
    strain: ['step'],
    sources: ['nhsBalance'],
    signOff: null,
  },
  {
    id: 'step-up',
    name: 'Step up and down',
    text: 'Use the bottom stair and hold the rail. Step up with one leg, bring the other up to join it, then step down again slowly.',
    amount: { gentle: '3 steps each leg', usual: '5 steps each leg' },
    level: 2,
    kind: 'balance',
    strain: ['step'],
    sources: ['nhsBalance'],
    signOff: null,
  },
  {
    id: 'side-bend',
    name: 'Bend to the side',
    text: 'Stand tall with your feet hip-width apart. Slide one arm down your side, as far as is comfortable. Hold for 2 seconds, then change sides.',
    amount: { gentle: '2 times each side', usual: '3 times each side' },
    level: 2,
    kind: 'flexibility',
    strain: ['bend'],
    sources: ['nhsFlexibility'],
    signOff: null,
  },
  // Hands and wrists. The Arthritis UK page doesn’t say how many times, so a physiotherapist has to set the amounts.
  {
    id: 'wrist-turn',
    name: 'Turn your palm over',
    text: 'Sit with one elbow bent and your palm facing down. Slowly turn your forearm until your palm faces up, then turn it back down.',
    amount: { gentle: '3 times with each hand', usual: '5 times with each hand' },
    level: 0,
    kind: 'flexibility',
    strain: [],
    sources: ['arthritisHands'],
    signOff: null,
  },
  {
    id: 'hand-lift',
    name: 'Lift your hand',
    text: 'Rest your forearm on a table with your hand over the edge, palm down. Keep your fingers loose. Slowly lift your hand until you feel a gentle stretch, then lower it.',
    amount: { gentle: '3 times with each hand', usual: '5 times with each hand' },
    level: 0,
    kind: 'flexibility',
    strain: [],
    sources: ['arthritisHands'],
    signOff: null,
  },
  {
    id: 'hand-wave',
    name: 'Wave from the wrist',
    text: 'Rest your forearm on a table with your thumb pointing up. Slowly move your hand up and down from the wrist, as if you’re waving.',
    amount: { gentle: '3 times with each hand', usual: '5 times with each hand' },
    level: 0,
    kind: 'flexibility',
    strain: [],
    sources: ['arthritisHands'],
    signOff: null,
  },
  {
    id: 'finger-fists',
    name: 'Make a slow fist',
    text: 'Start with your fingers straight. Slowly curl them into a loose fist, then straighten them again.',
    amount: { gentle: '3 times with each hand', usual: '5 times with each hand' },
    level: 0,
    kind: 'flexibility',
    strain: [],
    sources: ['arthritisHands'],
    signOff: null,
  },
  {
    id: 'thumb-across',
    name: 'Move your thumb across',
    text: 'Hold your hand up, as if you’re saying stop, with your thumb out to the side. Slowly move your thumb across your palm, then back out.',
    amount: { gentle: '3 times with each hand', usual: '5 times with each hand' },
    level: 0,
    kind: 'flexibility',
    strain: [],
    sources: ['arthritisHands'],
    signOff: null,
  },
  {
    id: 'finger-squeeze',
    name: 'Gather a towel',
    text: 'Put your palm on a small towel on a table, with your fingers apart. Press down gently and pull your fingers together, so the towel bunches up. Then spread them out again.',
    amount: { gentle: '3 times with each hand', usual: '5 times with each hand' },
    level: 0,
    kind: 'strength',
    strain: [],
    sources: ['arthritisHands'],
    signOff: null,
  },
];

const byId = new Map(MOVES.map((move) => [move.id, move]));

export const moveById = (id: string): Move => {
  const move = byId.get(id);
  if (!move) throw new Error(`No move called ${id}`);
  return move;
};
