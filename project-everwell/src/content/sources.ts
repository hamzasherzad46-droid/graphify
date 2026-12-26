/** Every health page names one of these. `reviewed` is the date printed on the source page. */
export interface Source {
  name: string;
  title: string;
  url: string;
  reviewed: string | null;
}

export const SOURCES = {
  nhsActivity: {
    name: 'NHS',
    title: 'Physical activity guidelines for older adults',
    url: 'https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-older-adults/',
    reviewed: '2024-08-15',
  },
  nhsSitting: {
    name: 'NHS',
    title: 'Sitting exercises',
    url: 'https://www.nhs.uk/live-well/exercise/sitting-exercises/',
    reviewed: '2024-01-18',
  },
  nhsStrength: {
    name: 'NHS',
    title: 'Strength exercises',
    url: 'https://www.nhs.uk/live-well/exercise/strength-exercises/',
    reviewed: '2024-02-28',
  },
  nhsBalance: {
    name: 'NHS',
    title: 'Balance exercises',
    url: 'https://www.nhs.uk/live-well/exercise/balance-exercises/',
    reviewed: '2023-11-07',
  },
  nhsFlexibility: {
    name: 'NHS',
    title: 'Flexibility exercises',
    url: 'https://www.nhs.uk/live-well/exercise/flexibility-exercises/',
    reviewed: '2023-11-20',
  },
  nhsWarmUp: {
    name: 'NHS',
    title: 'How to warm up before exercising',
    url: 'https://www.nhs.uk/live-well/exercise/how-to-warm-up-before-exercising/',
    reviewed: '2026-06-24',
  },
  nhsKneeExercises: {
    name: 'NHS',
    title: 'Knee exercises for runners',
    url: 'https://www.nhs.uk/live-well/exercise/knee-exercises-for-runners/',
    reviewed: '2024-09-20',
  },
  nhsBack: {
    name: 'NHS',
    title: 'Back pain',
    url: 'https://www.nhs.uk/conditions/back-pain/',
    reviewed: '2026-03-05',
  },
  nhsNeck: {
    name: 'NHS',
    title: 'Neck pain',
    url: 'https://www.nhs.uk/symptoms/neck-pain-and-stiff-neck/',
    reviewed: '2023-04-27',
  },
  nhsKnee: {
    name: 'NHS',
    title: 'Knee pain',
    url: 'https://www.nhs.uk/symptoms/knee-pain/',
    reviewed: '2023-12-21',
  },
  nhsShoulder: {
    name: 'NHS',
    title: 'Shoulder pain',
    url: 'https://www.nhs.uk/symptoms/shoulder-pain/',
    reviewed: '2023-05-22',
  },
  nhsHip: {
    name: 'NHS',
    title: 'Hip pain in adults',
    url: 'https://www.nhs.uk/symptoms/hip-pain/',
    reviewed: '2025-11-20',
  },
  nhsFinger: {
    name: 'NHS',
    title: 'Finger pain',
    url: 'https://www.nhs.uk/symptoms/hand-pain/finger-pain/',
    reviewed: '2025-11-05',
  },
  nhsFalls: {
    name: 'NHS',
    title: 'Falls',
    url: 'https://www.nhs.uk/conditions/falls/',
    reviewed: '2025-03-06',
  },
  nhsBones: {
    name: 'NHS',
    title: 'Keep bones healthy over 65',
    url: 'https://www.nhs.uk/live-well/bone-health/keep-your-bones-strong-over-65/',
    reviewed: '2023-10-31',
  },
  nhsBoneFood: {
    name: 'NHS',
    title: 'Food for healthy bones',
    url: 'https://www.nhs.uk/live-well/bone-health/food-for-strong-bones/',
    reviewed: '2024-04-25',
  },
  nhsVitaminD: {
    name: 'NHS',
    title: 'Vitamin D',
    url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-d/',
    reviewed: null,
  },
  nhsMeningitis: {
    name: 'NHS',
    title: 'Meningitis',
    url: 'https://www.nhs.uk/conditions/meningitis/',
    reviewed: null,
  },
  nhsChestPain: {
    name: 'NHS',
    title: 'Chest pain',
    url: 'https://www.nhs.uk/symptoms/chest-pain/',
    reviewed: null,
  },
  nhsOsteoarthritis: {
    name: 'NHS',
    title: 'Osteoarthritis: treatment and support',
    url: 'https://www.nhs.uk/conditions/osteoarthritis/treatment/',
    reviewed: null,
  },
  niceOsteoarthritis: {
    name: 'NICE',
    title: 'Osteoarthritis in over 16s (NG226)',
    url: 'https://www.nice.org.uk/guidance/ng226/chapter/recommendations',
    reviewed: null,
  },
  niceFalls: {
    name: 'NICE',
    title: 'Falls (NG249)',
    url: 'https://www.nice.org.uk/guidance/ng249/chapter/recommendations',
    reviewed: null,
  },
  royalFreePain: {
    name: 'Royal Free London NHS',
    title: 'Managing chronic pain, including pacing',
    url: 'https://www.royalfree.nhs.uk/patients-and-visitors/patient-information-leaflets/strategies-for-managing-chronic-pain',
    reviewed: null,
  },
  arthritisHands: {
    name: 'Arthritis UK',
    title: 'Exercises for the fingers, hands and wrists',
    url: 'https://www.arthritis-uk.org/information-and-support/living-with-arthritis/health-and-wellbeing/exercising-with-arthritis/exercises-for-healthy-joints/exercises-for-the-fingers-hands-and-wrists/',
    reviewed: null,
  },
  alzheimersBrainTraining: {
    name: 'Alzheimer’s Society',
    title: 'Brain training and dementia',
    url: 'https://www.alzheimers.org.uk/braintraining',
    reviewed: null,
  },
  reportFraud: {
    name: 'Report Fraud',
    title: 'News and alerts',
    url: 'https://www.reportfraud.police.uk/news/',
    reviewed: null,
  },
  ageUkScams: {
    name: 'Age UK',
    title: 'AI scams: how to spot them and stay safe',
    url: 'https://www.ageuk.org.uk/information-advice/money-legal/scams-fraud/ai-scams/',
    reviewed: '2026-08-19',
  },
  which: {
    name: 'Which?',
    title: 'The latest scam alerts from Which?',
    url: 'https://www.which.co.uk/news/article/the-latest-scam-alerts-from-which-aBRLy2b02WkC',
    reviewed: '2026-12-21',
  },
  tradingStandards: {
    name: 'National Trading Standards',
    title: 'Phone scams take sinister twist as victims’ voices cloned',
    url: 'https://www.nationaltradingstandards.uk/news/phone-scams-take-sinister-twist-as-victims-voices-cloned/',
    reviewed: null,
  },
} as const satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;
