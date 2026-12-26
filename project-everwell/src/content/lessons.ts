import type { Signed } from './signoff';

export interface Lesson extends Signed {
  id: string;
  title: string;
  steps: string[];
  /** A safe go at it, inside the app. */
  practice: {
    question: string;
    choices: { text: string; right: boolean; reply: string }[];
  };
}

export const LESSONS: readonly Lesson[] = [
  {
    id: 'what-is-ai',
    title: 'What AI is',
    steps: [
      'AI is short for artificial intelligence. It’s a computer program that has learned from a huge amount of writing and pictures.',
      'You can talk to it in ordinary words, and it answers in ordinary words. That can make it feel like a person. It isn’t one.',
      'It works by predicting what words should come next. It doesn’t know you, and it has no feelings.',
      'The Ask button in this app uses AI. You’re always talking to a computer.',
    ],
    practice: {
      question: 'An AI writes, “I’m so glad we’re friends.” What’s really going on?',
      choices: [
        {
          text: 'It’s a computer putting words together',
          right: true,
          reply: 'Yes. It can sound warm, but there’s nobody there.',
        },
        {
          text: 'It’s a person typing',
          right: false,
          reply: 'It’s a computer, even when it sounds friendly.',
        },
      ],
    },
    signOff: null,
  },
  {
    id: 'what-ai-gets-wrong',
    title: 'What chatbots get wrong',
    steps: [
      'A chatbot is a program you can type or talk to. It can be very sure of itself and still be wrong.',
      'It can make up facts, names, phone numbers and prices. This isn’t lying. It doesn’t know the difference.',
      'It may not know today’s news.',
      'For health, money or the law, check with a person you trust, or an official number.',
    ],
    practice: {
      question: 'A chatbot gives you a phone number for your bank. What should you do?',
      choices: [
        { text: 'Ring it straight away', right: false, reply: 'It could be made up. Use the number on the back of your card.' },
        {
          text: 'Use the number on my bank card',
          right: true,
          reply: 'Yes. A number you already have is always better.',
        },
      ],
    },
    signOff: null,
  },
  {
    id: 'asking-well',
    title: 'How to ask a good question',
    steps: [
      'Ask one thing at a time.',
      'Say what you’re using, such as “on my Samsung phone”.',
      'Say what you can see, such as “there’s a red dot with a 2 in it”.',
      'If the answer is too long or confusing, say “Say that more simply”.',
    ],
    practice: {
      question: 'Which question will get the better answer?',
      choices: [
        { text: '“It’s not working”', right: false, reply: 'It can’t tell what “it” is. Say what you’re using and what you see.' },
        {
          text: '“My iPhone says the storage is full. What do I do?”',
          right: true,
          reply: 'Yes. It says what you’re using and what you can see.',
        },
      ],
    },
    signOff: null,
  },
  {
    id: 'never-type',
    title: 'What never to type in',
    steps: [
      'Never type a password or a PIN into a chatbot.',
      'Leave out bank details, card numbers and your National Insurance number.',
      'Be careful with other people’s private news too.',
      'If you wouldn’t write it on a postcard, don’t type it in.',
    ],
    practice: {
      question: 'Which of these is fine to tell a chatbot?',
      choices: [
        { text: 'My card number, so it can check my balance', right: false, reply: 'Never share a card number. Ring your bank on 159 instead.' },
        { text: 'What I’ve got in the fridge, for a recipe', right: true, reply: 'Yes. That gives nothing away.' },
      ],
    },
    signOff: null,
  },
  {
    id: 'turning-ai-off',
    title: 'Switching AI features off',
    steps: [
      'Many phones and apps now have AI built in. You don’t have to use it.',
      'In your phone’s Settings, use the search box at the top and type “AI”, “Siri” or “Assistant”.',
      'You’ll usually find a switch next to each one. Tap it to turn it off.',
      'If you change your mind, the same switch turns it back on.',
    ],
    practice: {
      question: 'You turned off an AI feature and now you miss it. What can you do?',
      choices: [
        { text: 'Turn the same switch back on', right: true, reply: 'Yes. You can change your mind as often as you like.' },
        { text: 'Buy a new phone', right: false, reply: 'No need. The same switch turns it back on.' },
      ],
    },
    signOff: null,
  },
];

export const lessonById = (id: string): Lesson | undefined =>
  LESSONS.find((lesson) => lesson.id === id);

export const SAFE_PHRASE_STEPS: readonly string[] = [
  'Scammers can copy a voice. A call that sounds like your grandson may not be him.',
  'Agree a secret phrase with your family, in person. Pick something silly that nobody could guess.',
  'If someone rings in a panic asking for money, ask them for the phrase.',
  'If they don’t know it, hang up. Ring your relative on the number you’ve always used.',
  'Don’t write the phrase in a message, and don’t tell it to this app. We’ll never ask for it.',
];
