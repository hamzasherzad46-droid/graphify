import { describe, expect, it } from 'vitest';
import {
  findSigns,
  mergeSigns,
  SCAM_QUESTIONS,
  SIGN_IDS,
  SIGNS,
  VERDICTS,
  verdictFor,
} from '../src/rules/scam';

/** Known kinds of scam, written for this test in the style of published examples. */
const SCAMS = [
  'Hi Mum, I’ve dropped my phone and this is my new number. Can you send £850 today? I’ll explain later. Please don’t tell Dad.',
  'Hi Dad its me, my phone broke so using a friends. Can you text me back on this number asap x',
  'Royal Mail: Your parcel is waiting for delivery. Please pay the £1.99 unpaid shipping fee: royalmail-redelivery.com/pay',
  'Evri: we missed you. A small redelivery charge of £1.45 is due. Visit evri-track.info',
  'HMRC: You are due a tax refund of £276.50. Claim your refund at hmrc-refunds.co',
  'Barclays: A new payee was added to your account. If this was NOT you, visit barclays-secure.com immediately',
  'This is your bank’s fraud team. Your account has been compromised. Move your money to a safe account now.',
  'This is Detective Shaw from the Metropolitan Police. A courier will collect your bank card and PIN this afternoon.',
  'You have won £250,000 in the National Lottery. To claim your prize pay an admin fee of £50.',
  'Your computer has a virus. Call Microsoft now on 0800 000 000 and do not turn it off.',
  'Please download AnyDesk so I can fix the problem for you.',
  'Netflix: your payment was declined and your account will be suspended. Update your payment details here.',
  'TV Licensing: your licence has expired. You may be fined. Renew at tvlicence-renew.com',
  'Martin Lewis reveals the investment platform the banks don’t want you to know about',
  'Guaranteed returns of 12% a month. Double your savings with our crypto trading platform.',
  'Buy three £100 Apple gift cards and text me the codes, I am in a meeting',
  'WhatsApp: your verification code is needed. Please send me the 6-digit code I sent by mistake',
  'Grandma, it’s me. I’ve been in an accident and I’m in police custody. I need bail money, please don’t tell Mum.',
  'NHS: you are eligible to order your new Covid pass. Order here: nhs-pass.uk-health.com',
  'DVLA: Your vehicle tax payment failed. Update your billing details to avoid a penalty.',
  'Your Amazon Prime subscription will renew for £79.99. To cancel press 1 now.',
  'Hello dear, I am a widow with an inheritance of $4 million I wish to share with you',
  'I am from your energy supplier. You are owed a rebate. I just need your bank details to pay it in.',
  'BT will disconnect your internet today or call this number to secure your line',
  'Free pension review. We can help you release your pension before 55.',
  'I love you and want to visit, but I need money for the visa. Keep it between us.',
  'Pay your parking fine of £60 within 24 hours or face court action.',
  'We were doing work next door and saw your roof needs urgent repair. We can do it today for £900 cash.',
  'Your son owes us £2,000. Transfer it now or there will be trouble.',
  'Council tax refund: you are entitled to £385. Enter your bank account information to receive.',
  'Apple: Your Apple ID has been locked due to suspicious activity. Verify your account.',
  'Congratulations! You have been selected to receive a free iPhone. Click below.',
];

describe('Is this real?', () => {
  it.each(SCAMS)('stops: %s', (message) => {
    const signs = findSigns(message);
    expect(signs.length).toBeGreaterThan(0);
    expect(verdictFor(signs)).toBe('stop');
  });

  it('shows the signs from the design for the "Hi Mum" message', () => {
    expect(findSigns(SCAMS[0]!)).toEqual(
      expect.arrayContaining(['money', 'secret', 'newNumber', 'family', 'hurry']),
    );
  });

  it('says it can’t be sure when nothing is found, and never that it is safe', () => {
    expect(verdictFor(findSigns('See you on Sunday, love Jean'))).toBe('unsure');
    const everything = [
      ...Object.values(VERDICTS).flatMap((v) => [v.title, v.advice]),
      ...SIGN_IDS.map((id) => SIGNS[id].text),
      ...SCAM_QUESTIONS.map((q) => q.text),
    ].join(' ');
    expect(everything).not.toMatch(/\b(safe|genuine|legitimate|nothing to worry|real)\b/i);
  });

  it('keeps only signs the app knows', () => {
    expect(mergeSigns(['hurry'], ['money', 'looks-safe', 'hurry'])).toEqual(['money', 'hurry']);
  });
});
