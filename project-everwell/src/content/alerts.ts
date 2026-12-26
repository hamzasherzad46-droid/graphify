import type { SourceId } from './sources';

export type StoryKind = 'latest' | 'trickiest';

export interface ScamAlert {
  id: string;
  /** Something new, or a scam that fools careful people because the usual checks don't work. */
  kind: StoryKind;
  title: string;
  /** Why it fools people. Every one of the trickiest needs this. */
  why: string | null;
  happening: string;
  spot: string[];
  todo: string[];
  source: SourceId;
  sourceDate: string;
  /** Where an editor can check it. Never shown in the app, because our alerts don't have links. */
  page?: string;
  /**
   * The person who wrote it, from the official source. AI never writes a live alert.
   * Null means a placeholder: it only appears in preview builds, marked as a draft.
   */
  writtenBy: string | null;
  published: string | null;
}

export const ALERTS: readonly ScamAlert[] = [
  {
    id: 'sainsburys-gift',
    kind: 'latest',
    title: 'A free gift from “Sainsbury’s” that costs 99p',
    why: null,
    happening:
      'An email that looks like it’s from Sainsbury’s asks for your feedback. It leads to a copycat website that offers you a gift, then asks you to pay 99p. That’s how they get your card details.',
    spot: [
      'It offers you a gift, then asks for a small payment.',
      'Nothing else on the website works when you press it.',
    ],
    todo: [
      'Don’t press anything in the email. Delete it.',
      'If you’ve typed in your card details, call your bank on 159.',
    ],
    source: 'which',
    sourceDate: '21 December 2026',
    page: 'https://www.which.co.uk/news/article/the-latest-scam-alerts-from-which-aBRLy2b02WkC',
    writtenBy: null,
    published: null,
  },
  {
    id: 'premier-inn',
    kind: 'latest',
    title: 'Hotel booking messages that aren’t from the hotel',
    why: null,
    happening:
      'WhatsApp messages say they’re about your stay at Premier Inn. One person said theirs had their booking details and home address in it. They ask you to confirm on a copycat website, or to give your bank details.',
    spot: [
      'It asks you to confirm a booking you’ve already made.',
      'It knows real things about you. That doesn’t make it real.',
    ],
    todo: [
      'Don’t reply, and don’t press the link.',
      'Ring the hotel on a number you’ve found yourself.',
    ],
    source: 'which',
    sourceDate: '21 December 2026',
    page: 'https://www.which.co.uk/news/article/the-latest-scam-alerts-from-which-aBRLy2b02WkC',
    writtenBy: null,
    published: null,
  },
  {
    id: 'apple-pay-text',
    kind: 'latest',
    title: 'A text saying your Apple Pay is restricted',
    why: null,
    happening:
      'A text says your Apple Pay has been restricted, and asks you to press a link to check your details. The link leads to a website that steals them.',
    spot: [
      'It asks you to press a link to check your details.',
      'It comes from an ordinary mobile number.',
    ],
    todo: [
      'Don’t press the link.',
      'Forward the text to 7726. It’s free.',
    ],
    source: 'which',
    sourceDate: '16 December 2026',
    page: 'https://www.which.co.uk/news/article/the-latest-scam-alerts-from-which-aBRLy2b02WkC',
    writtenBy: null,
    published: null,
  },
  {
    id: 'royal-mail-cards',
    kind: 'latest',
    title: 'Fake “missed delivery” cards through the door',
    why: null,
    happening:
      'A card through your door says you’ve missed a parcel. A square code on it takes you to a fake Royal Mail website, which asks for a small fee and your bank details.',
    spot: [
      'It asks you to pay to have the parcel brought back. Royal Mail never does that.',
      'A real card about a charge is grey. It says “Fee to pay” or “Something for you”.',
    ],
    todo: [
      'Don’t scan the code.',
      'If you’ve paid, call your bank on 159.',
    ],
    source: 'which',
    sourceDate: '7 December 2026',
    page: 'https://www.which.co.uk/news/article/the-latest-scam-alerts-from-which-aBRLy2b02WkC',
    writtenBy: null,
    published: null,
  },
  {
    id: 'police-numbers',
    kind: 'latest',
    title: 'Scam calls that show a real police number',
    why: null,
    happening:
      'Criminals are ringing people and making a real police number show on the phone. Some calls are recordings, some use AI and some are a real person. They’re after your money or your personal details.',
    spot: [
      'The number looks right. That doesn’t prove who’s calling.',
      'They ask you to move money or share bank details. The police never do that by phone.',
    ],
    todo: [
      'Hang up.',
      'To check, call 101 yourself.',
    ],
    source: 'reportFraud',
    sourceDate: '15 October 2026',
    page: 'https://www.reportfraud.police.uk/news/alert-police-forces-being-impersonated-in-scam-calls/',
    writtenBy: null,
    published: null,
  },
  {
    id: 'courier-fraud-2026',
    kind: 'latest',
    title: 'Someone comes to collect your bank card',
    why: null,
    happening:
      'Someone rings, says they’re from your bank or the police, and sends a courier to collect your card, cash or valuables. There were 1,891 reports in 2025, with more than £21 million lost.',
    spot: [
      'They ask you to hand over a card, cash or something valuable.',
      'They tell you to keep it secret, even from your family.',
      'They want you to act today.',
    ],
    todo: [
      'Hang up. The police and your bank never send someone to collect money or cards.',
      'Wait a few minutes, then call your bank on 159.',
      'If someone is on their way to your home, call 999.',
    ],
    source: 'reportFraud',
    sourceDate: '2026',
    page: 'https://www.reportfraud.police.uk/courierfraud2026/',
    writtenBy: null,
    published: null,
  },
  {
    id: 'copied-voice',
    kind: 'trickiest',
    title: 'A call that sounds just like your family',
    why: 'The voice can sound exactly right, so you can’t go by what you hear.',
    happening:
      'Someone who sounds like a person you love rings in a panic and needs money now. Criminals can copy a voice from as little as three seconds of sound, perhaps from a video online.',
    spot: [
      'They’re upset, and they rush you.',
      'They need you to send money straight away.',
    ],
    todo: [
      'Hang up, and ring them on the number you already have.',
      'Agree a safe phrase with your family. Never send it in a text.',
    ],
    source: 'ageUkScams',
    sourceDate: '19 August 2026',
    page: 'https://www.ageuk.org.uk/information-advice/money-legal/scams-fraud/ai-scams/',
    writtenBy: null,
    published: null,
  },
  {
    id: 'bank-fraud-team',
    kind: 'trickiest',
    title: 'A call from your bank’s “fraud team”',
    why: 'Your bank’s real number can show on your phone, and they may already know things about you.',
    happening:
      'A caller says your money is at risk. They ask you to move it to a “safe account”, or to read out a code.',
    spot: [
      'They talk about a safe account. There’s no such thing.',
      'They want you to do it right away.',
    ],
    todo: [
      'Hang up. It isn’t rude, and your real bank won’t mind.',
      'Wait a few minutes, then call your bank on 159.',
    ],
    source: 'ageUkScams',
    sourceDate: '19 August 2026',
    page: 'https://www.ageuk.org.uk/information-advice/money-legal/scams-fraud/ai-scams/',
    writtenBy: null,
    published: null,
  },
  {
    id: 'survey-voice',
    kind: 'trickiest',
    title: 'A friendly survey that copies your voice',
    why: 'Nobody asks you for money, so nothing seems wrong.',
    happening:
      'Someone rings with a “lifestyle survey”. They use your answers, and a computer copy of your voice, to set up direct debits you never agreed to.',
    spot: [
      'It asks personal questions, such as about your health or your money.',
      'Payments you don’t recognise turn up on your bank statement.',
    ],
    todo: [
      'Say “no, thank you” and hang up.',
      'Check your bank statement regularly.',
      'If you don’t recognise a payment, call your bank on 159.',
    ],
    source: 'tradingStandards',
    sourceDate: '5 February 2026',
    page: 'https://www.nationaltradingstandards.uk/news/phone-scams-take-sinister-twist-as-victims-voices-cloned/',
    writtenBy: null,
    published: null,
  },
  {
    id: 'friend-vote',
    kind: 'trickiest',
    title: '“Could you vote for Eliška?”',
    why: 'It really does come from your friend’s phone number, because their account has been taken over.',
    happening:
      'A WhatsApp message from someone you know asks you to vote for a girl in a ballet competition. The website asks for your mobile number, then for a code. That code lets criminals into your WhatsApp.',
    spot: [
      'It asks you to type in a code sent to your phone.',
      'It’s not the sort of thing your friend usually sends.',
    ],
    todo: [
      'Don’t press the link, and never share a code.',
      'Ring your friend to tell them, so they can get their account back.',
    ],
    source: 'which',
    sourceDate: '3 November 2026',
    page: 'https://www.which.co.uk/news/article/the-latest-scam-alerts-from-which-aBRLy2b02WkC',
    writtenBy: null,
    published: null,
  },
  {
    id: 'famous-face',
    kind: 'trickiest',
    title: 'A famous face with a money tip',
    why: 'The video can look perfect, and you may be shown profits that aren’t real.',
    happening:
      'Adverts use fake videos of well-known people to sell investments. £24.3 million was stolen through AI investment scams from January to August 2026. Nearly 8 in 10 reports were from people aged 60 or over.',
    spot: [
      'Someone famous recommends an easy way to make money.',
      'You’re asked to pay a fee before you can take your money out.',
    ],
    todo: [
      'Don’t give them your details.',
      'Before you invest, check the firm with the Financial Conduct Authority.',
    ],
    source: 'reportFraud',
    sourceDate: '27 October 2026',
    page: 'https://www.reportfraud.police.uk/news/alert-ai-enabled-investment-endorsement-schemes/',
    writtenBy: null,
    published: null,
  },
  {
    id: 'money-back',
    kind: 'trickiest',
    title: '“We can get your money back”',
    why: 'They may know all about the first scam, so they sound official.',
    happening:
      'After someone has lost money, criminals ring again. They say they’re the police, or a company that can get the money back for a fee. It’s part of the same scam.',
    spot: [
      'They ring you out of the blue.',
      'They ask for a fee first. Real organisations never do.',
    ],
    todo: [
      'Hang up, and don’t pay anything.',
      'Ask your own bank about getting your money back, on 159.',
    ],
    source: 'ageUkScams',
    sourceDate: '19 August 2026',
    page: 'https://www.ageuk.org.uk/information-advice/money-legal/scams-fraud/ai-scams/',
    writtenBy: null,
    published: null,
  },
];
