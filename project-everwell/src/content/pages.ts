import type { Feature } from '../config';
import type { Area } from './routines';
import type { Signed } from './signoff';
import type { SourceId } from './sources';

export interface Page extends Signed {
  id: string;
  title: string;
  /** Read out when someone asks about this. One or two sentences. */
  short: string;
  sections: { heading?: string; text?: string; list?: string[] }[];
  sources: SourceId[];
  area?: Area;
  feature?: Feature;
  /** Words that point a spoken question at this page. */
  words: string[];
}

export const PAGES: readonly Page[] = [
  {
    id: 'back-care',
    title: 'Looking after your back',
    short: 'Keep moving if you can. Short walks and gentle stretches help more than staying in bed.',
    area: 'back',
    sections: [
      {
        heading: 'Keep moving',
        list: [
          'Stay active and carry on with everyday things.',
          'Take a few short walks instead of one long one.',
          'Don’t stay in bed for long periods.',
        ],
      },
      {
        heading: 'Heat and cold',
        list: [
          'For stiffness, use a hot water bottle wrapped in a tea towel.',
          'For swelling, use frozen peas wrapped in a tea towel.',
        ],
      },
      {
        heading: 'See your GP if',
        list: [
          'It hasn’t improved after a few weeks.',
          'It’s worse at night, or doesn’t ease with rest.',
          'It’s stopping you doing everyday things.',
        ],
      },
    ],
    sources: ['nhsBack'],
    words: ['back', 'backache', 'lumbago'],
    signOff: null,
  },
  {
    id: 'neck-care',
    title: 'Looking after your neck',
    short: 'A low, firm pillow, and heat or cold, can help a sore neck. Don’t drive if it’s hard to turn your head.',
    area: 'neck',
    sections: [
      {
        heading: 'Every day',
        list: [
          'Use a low, firm pillow.',
          'Don’t keep your neck in one position for long.',
          'Sit upright, with your shoulders rolled gently back.',
        ],
      },
      {
        heading: 'Heat and cold',
        list: [
          'Frozen peas wrapped in a tea towel, for 5 minutes, 3 times a day.',
          'Or a hot water bottle wrapped in a tea towel, for 20 minutes, 2 or 3 times a day.',
        ],
      },
      {
        heading: 'Driving',
        text: 'Don’t drive or cycle if it’s difficult to turn your head.',
      },
      {
        heading: 'See your GP if',
        list: [
          'The pain or stiffness hasn’t gone after a few weeks.',
          'You have pins and needles or a cold arm.',
        ],
      },
    ],
    sources: ['nhsNeck'],
    words: ['neck', 'pillow'],
    signOff: null,
  },
  {
    id: 'shoulder-care',
    title: 'Looking after your shoulders',
    short: 'Keep your shoulder moving gently. Resting it completely can stop it getting better.',
    area: 'shoulders',
    sections: [
      {
        heading: 'Every day',
        list: [
          'Keep your shoulder moving gently.',
          'Sit with a cushion behind your lower back.',
          'Rest your arm on a cushion in your lap.',
        ],
      },
      {
        heading: 'Try not to',
        list: [
          'Stop using your shoulder completely.',
          'Do things that seem to make it worse.',
          'Use heavy gym equipment.',
        ],
      },
      {
        heading: 'See your GP if',
        list: [
          'It’s getting worse, or hasn’t improved after 2 weeks.',
          'It’s very difficult to move your arm.',
        ],
      },
    ],
    sources: ['nhsShoulder'],
    words: ['shoulder', 'shoulders'],
    signOff: null,
  },
  {
    id: 'hip-care',
    title: 'Looking after your hips',
    short: 'Keep moving if you can, but don’t overdo it. Low chairs and heavy bags put extra strain on your hips.',
    area: 'hips',
    sections: [
      {
        heading: 'Every day',
        list: [
          'Keep moving if you can, without overdoing it.',
          'Wear comfortable shoes with a soft sole.',
          'Choose a higher chair. Low ones press on your hips.',
          'Don’t carry anything heavy.',
        ],
      },
      {
        heading: 'See your GP if',
        list: [
          'It hasn’t improved after 2 weeks at home.',
          'It’s affecting your sleep or everyday life.',
          'You’re stiff for more than 30 minutes after waking.',
        ],
      },
    ],
    sources: ['nhsHip'],
    words: ['hip', 'hips'],
    signOff: null,
  },
  {
    id: 'knee-care',
    title: 'Looking after your knees',
    short: 'Try not to stand for long, and use an ice pack wrapped in a tea towel for up to 20 minutes.',
    area: 'knees',
    sections: [
      {
        heading: 'When it’s sore',
        list: [
          'Try not to stand for a long time.',
          'Hold frozen peas in a tea towel on your knee, for up to 20 minutes every 2 to 3 hours.',
        ],
      },
      {
        heading: 'On the stairs',
        text: 'Hold the rail and take one step at a time.',
      },
      {
        heading: 'See your GP if',
        text: 'The pain hasn’t improved within a few weeks.',
      },
    ],
    sources: ['nhsKnee', 'nhsFalls'],
    words: ['knee', 'knees'],
    signOff: null,
  },
  {
    id: 'hand-care',
    title: 'Jars, taps, buttons and stairs',
    short: 'Gadgets can take the strain off sore hands, such as a jar opener, a tap turner or a button hook.',
    area: 'hands',
    sections: [
      {
        heading: 'Jars',
        text: 'Use a jar opener, or a rubber grip to stop your hand slipping.',
      },
      {
        heading: 'Taps',
        text: 'Lever taps, or tap turners that fit over the old ones, need less grip.',
      },
      {
        heading: 'Buttons and zips',
        text: 'A button hook does the pulling. A ring or loop on a zip gives you more to hold.',
      },
      {
        heading: 'Stairs',
        text: 'A rail on both sides shares the work between your hands.',
      },
      {
        heading: 'See your GP if',
        list: [
          'It hasn’t improved after 2 weeks at home.',
          'Your hand tingles or starts to feel numb.',
          'You have diabetes and your hand hurts.',
        ],
      },
    ],
    sources: ['nhsFinger', 'nhsOsteoarthritis'],
    words: ['hand', 'hands', 'finger', 'fingers', 'thumb', 'thumbs', 'wrist', 'jar', 'grip'],
    signOff: null,
  },
  {
    id: 'sore-at-first',
    title: 'Joints may be sore at first',
    short: 'Your joints may hurt a little more when you first start. Regular practice is what pays off.',
    sections: [
      {
        text: 'Your joints may hurt a little more when you first start. Regular practice is what pays off, so little and often is best.',
      },
      {
        text: 'Exercise is one of the main treatments for osteoarthritis, whatever your age.',
      },
      {
        heading: 'Stop and get advice if',
        text: 'A pain is sharp, or a joint is hot, very swollen or can’t take your weight.',
      },
    ],
    sources: ['niceOsteoarthritis', 'nhsOsteoarthritis'],
    words: ['arthritis', 'osteoarthritis', 'joint', 'joints', 'sore', 'stiff'],
    signOff: null,
  },
  {
    id: 'weekly-aim',
    title: 'How much to do each week',
    short: 'Move a little every day, and work on strength, balance and flexibility on at least two days a week.',
    sections: [
      {
        list: [
          'Do something every day, even if it’s light.',
          'Work on strength, balance and flexibility on at least 2 days a week.',
          'Over time, build up to 150 minutes a week of activity that makes you a bit warmer and faster of breath.',
        ],
      },
      {
        heading: 'What counts as light',
        text: 'Making a cup of tea, dusting, making the bed or a slow walk.',
      },
      {
        heading: 'Speak to your GP first if',
        text: 'You haven’t exercised for some time, or you have a medical condition.',
      },
    ],
    sources: ['nhsActivity'],
    words: ['exercise', 'week', 'much', 'active', 'activity', 'walking', 'walk'],
    signOff: null,
  },
  {
    id: 'after-a-fall',
    title: 'If you’ve had a fall',
    short: 'Tell your GP about any fall, even if you weren’t hurt. They can check why it happened and what would help.',
    sections: [
      {
        heading: 'Call 999 if',
        list: ['You may have hurt your head, back, neck or hip.', 'You can’t get up.'],
      },
      { heading: 'Call 111 if', text: 'You’re in pain or feel unwell.' },
      {
        heading: 'See your GP if',
        text: 'You’ve had a fall, or you’re worried about your balance.',
      },
    ],
    sources: ['nhsFalls'],
    words: ['fall', 'fallen', 'fell', 'falls', 'balance', 'unsteady', 'wobbly'],
    signOff: null,
  },
  {
    id: 'bone-food',
    title: 'Food for strong bones',
    short: 'Bones need calcium and protein. Milk, cheese, yoghurt, sardines, tofu and green vegetables all help.',
    feature: 'boneHealth',
    sections: [
      {
        heading: 'Easy meals with calcium',
        list: [
          'Porridge made with milk, or a plant drink with added calcium',
          'Sardines or pilchards on toast',
          'Cauliflower or broccoli cheese',
          'Yoghurt with chopped nuts',
        ],
      },
      {
        heading: 'Easy meals with protein',
        list: ['Eggs on toast', 'Baked beans on toast', 'Chicken or lentil soup', 'Fish pie'],
      },
      {
        heading: 'If your appetite is small',
        text: 'Staying active helps your appetite. Some medicines can put you off food, so ask your GP or pharmacist.',
      },
    ],
    sources: ['nhsBoneFood', 'nhsBones'],
    words: ['calcium', 'protein', 'bones', 'bone', 'food', 'eat', 'meals'],
    signOff: null,
  },
  {
    id: 'vitamin-d',
    title: 'Vitamin D in winter',
    short: 'From October to March, the NHS suggests all adults consider taking 10 micrograms of vitamin D a day.',
    feature: 'boneHealth',
    sections: [
      {
        text: 'We make vitamin D from sunlight on our skin. Between October and March the sun in the UK isn’t strong enough.',
      },
      {
        text: 'The NHS suggests all adults consider a daily supplement of 10 micrograms over the winter. Supermarkets and pharmacies sell it.',
      },
      {
        heading: 'All year round',
        text: 'It’s recommended all year if you’re not often outdoors, or usually cover most of your skin. Consider it all year if you have dark skin.',
      },
      {
        heading: 'Ask first',
        text: 'If you take other medicines or have a medical condition, ask your pharmacist before you start.',
      },
    ],
    sources: ['nhsVitaminD', 'nhsBones'],
    words: ['vitamin', 'vitamins', 'supplement', 'sunlight'],
    signOff: null,
  },
  {
    id: 'osteoporosis',
    title: 'Moving safely with osteoporosis',
    short: 'Keep active, but bend your knees when you lift and avoid awkward bending. Your GP can tell you which exercises suit you.',
    feature: 'boneHealth',
    sections: [
      {
        list: [
          'Bend your knees when you pick something up.',
          'Avoid awkward bending and lifting.',
          'Ask your GP before any high-impact exercise.',
        ],
      },
      {
        text: 'If you told us you have osteoporosis, we’ve already hidden bending, twisting and high-impact moves.',
      },
    ],
    sources: ['nhsBones'],
    words: ['osteoporosis', 'brittle', 'fracture'],
    signOff: null,
  },
  {
    id: 'living-with-pain',
    title: 'Living with long-term pain',
    short: 'Pacing helps: do a little, rest before it hurts, then do a little more, on good days as well as bad.',
    feature: 'pacing',
    sections: [
      {
        text: 'On a good day it’s tempting to do everything at once, then pay for it later. Pacing means stopping for a rest before the pain builds.',
      },
      {
        list: [
          'Split big jobs into small parts.',
          'Rest between the parts, even if you feel fine.',
          'Do about the same on good days and bad days.',
        ],
      },
    ],
    sources: ['royalFreePain'],
    words: ['chronic', 'pacing', 'flare', 'long-term'],
    signOff: null,
  },
];

export const pageById = (id: string): Page | undefined => PAGES.find((page) => page.id === id);

export interface StepGuide extends Signed {
  id: string;
  title: string;
  steps: { text: string; note?: string }[];
  sources: SourceId[];
}

/** Works offline: the text ships with the app. */
export const GETTING_UP: StepGuide = {
  id: 'getting-up',
  title: 'Getting up after a fall',
  steps: [
    {
      text: 'Stay still for a couple of minutes. Check for pain or injury.',
      note: 'Call 999 if you may have hurt your head, back, neck or hip, or if you can’t get up.',
    },
    { text: 'If you feel able to get up, roll onto your side.' },
    { text: 'Use your arms to push yourself up onto your hands and knees.' },
    { text: 'Crawl to something solid, such as a heavy chair, and hold on to it.' },
    { text: 'Put one foot flat on the floor. Hold on, and stand up slowly.' },
    {
      text: 'Sit down and rest.',
      note: 'Tell your GP you’ve had a fall, even if you feel fine.',
    },
  ],
  sources: ['nhsFalls'],
  signOff: null,
};

export const CANT_GET_UP: StepGuide = {
  id: 'cant-get-up',
  title: 'If you can’t get up',
  steps: [
    { text: 'Call 999, or press your personal alarm.' },
    { text: 'If you can’t reach a phone, shout, or bang on the wall or floor.' },
    { text: 'Keep warm. Cover yourself with a coat, towel or rug.' },
    { text: 'Keep moving. Roll from side to side, and gently move your arms and legs.' },
    { text: 'Change position about every half an hour.' },
  ],
  sources: ['nhsFalls'],
  signOff: null,
};

/** The home check and the list of check-ups, approved together. */
export const FALLS_CHECKS: Signed & { sources: SourceId[] } = { sources: ['nhsFalls'], signOff: null };

export const HOME_CHECK: readonly { room: string; items: { id: string; text: string }[] }[] = [
  {
    room: 'Living room',
    items: [
      { id: 'rugs', text: 'Loose rugs are taken up or held down' },
      { id: 'wires', text: 'Wires are out of the way' },
      { id: 'clutter', text: 'You can walk across without stepping round things' },
    ],
  },
  {
    room: 'Stairs and hall',
    items: [
      { id: 'stair-light', text: 'There’s a light switch at the top and the bottom' },
      { id: 'stair-rail', text: 'The rail is firm, all the way up' },
      { id: 'stair-clear', text: 'Nothing is left on the stairs' },
    ],
  },
  {
    room: 'Bathroom',
    items: [
      { id: 'bath-mat', text: 'There’s a non-slip mat in the bath or shower' },
      { id: 'grab-rail', text: 'There’s a grab rail where you need one' },
    ],
  },
  {
    room: 'Kitchen',
    items: [
      { id: 'reach', text: 'Things you use every day are easy to reach' },
      { id: 'spills', text: 'There’s a cloth or mop handy for spills' },
    ],
  },
  {
    room: 'Bedroom',
    items: [
      { id: 'night-light', text: 'You can reach a light from your bed' },
      { id: 'phone', text: 'A phone or personal alarm is within reach' },
      { id: 'slippers', text: 'Your slippers fit well and grip the floor' },
    ],
  },
];

export const CHECK_UPS: readonly { id: string; name: string; why: string }[] = [
  { id: 'eyes', name: 'Eye test', why: 'Poor sight makes trips more likely.' },
  { id: 'hearing', name: 'Hearing check', why: 'Ear problems can affect your balance.' },
  { id: 'feet', name: 'Feet', why: 'Sore feet make it harder to get about.' },
  {
    id: 'medicines',
    name: 'Medicines review',
    why: 'Some medicines can make you dizzy. Don’t stop any without asking your GP or pharmacist.',
  },
];
