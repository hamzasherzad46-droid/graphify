import { tidy } from './text';

/**
 * The only things a scam check can report. AI may add signs from this list, but the words
 * on screen are always ours, and none of them says a message is safe.
 */
export const SIGNS = {
  money: { strong: true, text: 'It asks you for money.' },
  handover: { strong: true, text: 'It asks you to hand over a card, cash or valuables.' },
  code: { strong: true, text: 'It asks for a PIN, password or code.' },
  secret: { strong: true, text: 'It tells you to keep it secret.' },
  giftcard: { strong: true, text: 'It asks for gift cards or cryptocurrency.' },
  remote: { strong: true, text: 'It wants to control your phone or computer.' },
  newNumber: { strong: true, text: 'It comes from a new number.' },
  family: { strong: true, text: 'It says it’s from family, but you can’t be sure.' },
  prize: { strong: true, text: 'It says you’ve won something, or are owed money.' },
  threat: { strong: true, text: 'It threatens you, or says your account is in trouble.' },
  investment: { strong: true, text: 'It promises easy money, or uses a famous face.' },
  hurry: { strong: true, text: 'It wants you to hurry.' },
  details: { strong: true, text: 'It asks for your personal or bank details.' },
  pretending: { strong: false, text: 'It says it’s from a bank, the police or a well-known company.' },
  link: { strong: false, text: 'It wants you to press a link.' },
  stranger: { strong: false, text: 'It’s from someone you don’t know.' },
} as const;

export type SignId = keyof typeof SIGNS;
export const SIGN_IDS = Object.keys(SIGNS) as SignId[];

const PATTERNS: Partial<Record<SignId, RegExp[]>> = {
  money: [
    /\b(?:send|transfer|pay|lend|wire|move|deposit|forward)\b[^.?!]{0,45}(?:£|\$|€|\bmoney\b|\bfunds?\b|\bcash\b|\bpounds?\b|\bsavings\b|\bfees?\b|\bpayment\b|\bbill\b|\brent\b|\d{2,})/,
    /(?:£|\$|€)\s?\d[\d,.]*[^.?!]{0,40}\b(?:to (?:pay|release|redeliver|claim|cover|settle)|fee|charge|owed|due|unpaid|outstanding)\b/,
    /\b(?:unpaid|outstanding|small|delivery|shipping|customs|admin(?:istration)?|release|upfront|processing) (?:fee|charge|payment|duty|balance|toll|fine)\b/,
    /\b(?:need|want)(?:ed|s)?\b[^.?!]{0,30}\b(?:money|cash|£\s?\d+|\d+ (?:pounds|quid))\b/,
    /\bsafe account\b/,
    /\b(?:renew(?:s|ed|al)?|charged?|debited|billed|taken from your account)\b[^.?!]{0,30}(?:£|\$|€)\s?\d/,
    /\bpay (?:it|this|now|today|immediately|here|the)\b/,
  ],
  handover: [
    /\bcourier\b[^.?!]{0,60}\b(?:collect|pick up|cards?|cash)\b/,
    /\b(?:collect|pick up|hand over|give)\b[^.?!]{0,40}\b(?:your )?(?:bank )?(?:cards?|cash|jewellery|gold|valuables)\b/,
  ],
  code: [
    /\b(?:pin|password|passcode|one[- ]time|security code|verification code|otp|cvv|(?:\d|six|four)[- ]digit code|log ?in details)\b/,
    /\b(?:tell|give|send|read|share|forward|text|confirm)\b[^.?!]{0,30}\bcode\b/,
  ],
  secret: [
    /\b(?:don'?t|do not|never|please don'?t) (?:tell|mention|say anything|speak|discuss|share this)\b/,
    /\b(?:keep (?:this|it) (?:a )?(?:secret|quiet|private|between us|to yourself|confidential)|between you and me|strictly confidential)\b/,
  ],
  giftcard: [
    /\bgift ?cards?\b|\b(?:itunes|steam|google play|amazon) (?:cards?|vouchers?)\b/,
    /\b(?:bitcoin|crypto(?:currency)?|ethereum|usdt)\b/,
  ],
  remote: [
    /\b(?:anydesk|any desk|teamviewer|team viewer|quick ?support|rustdesk|remote (?:access|control|desktop))\b/,
    /\b(?:download|install)\b[^.?!]{0,40}\b(?:so (?:i|we) can|to let (?:me|us)|to (?:fix|secure|protect))\b/,
    /\b(?:virus|viruses|malware|hacked|infected)\b[^.?!]{0,80}\b(?:call|ring|click|computer|device|phone|download)\b/,
    /\btake control of your\b/,
  ],
  newNumber: [
    /\b(?:new|different|temporary|temp|friend'?s) (?:mobile |phone )?(?:number|phone)\b/,
    /\b(?:lost|broke(?:n)?|dropped|smashed|cracked|damaged)\b[^.?!]{0,20}\b(?:my )?(?:phone|mobile|screen)\b/,
    /\bphone (?:is |has |'s |got |was )?(?:broke(?:n)?|lost|stolen|smashed|fell|fallen)\b/,
    /\bsave this number\b/,
  ],
  family: [
    /^(?:hi|hello|hey|hiya)?[ ,]*(?:mum|mom|dad|nan|nana|nanny|gran|granny|grandma|grandad|grandpa|auntie?|uncle)\b/,
    /\b(?:it'?s|its) (?:me|your (?:son|daughter|grandson|granddaughter|niece|nephew))\b/,
    /\b(?:in (?:prison|jail|police custody)|been (?:arrested|in an accident)|bail)\b/,
  ],
  prize: [
    /\b(?:you(?:'ve| have)?|you are|you're)\b[^.?!]{0,30}\b(?:won|winner|selected|chosen|entitled|eligible|due a|owed)\b/,
    /\b(?:claim|collect|receive) your\b[^.?!]{0,30}\b(?:prize|refund|reward|rebate|gift|winnings|payment|compensation|discount|grant)\b/,
    /\b(?:tax|council tax|energy|vat|hmrc|tv licen[cs]e) (?:refund|rebate|discount|repayment)\b/,
    /\b(?:lottery|inheritance|unclaimed)\b/,
    /\bfree (?:iphone|gift|voucher|cruise|holiday)\b/,
  ],
  threat: [
    /\b(?:account|card|licen[cs]e|service|access|line|benefits?|pension|number|profile|vehicle)\b[^.?!]{0,30}\b(?:suspend(?:ed)?|block(?:ed)?|lock(?:ed)?|clos(?:ed|ure)|cancel(?:led)?|restrict(?:ed)?|expir(?:ed?|es|ing)|terminat(?:ed|ion)|compromised|limited|disconnected|on hold)\b/,
    /\b(?:suspicious|unusual|fraudulent|unauthori[sz]ed|unrecogni[sz]ed) (?:activity|transactions?|payments?|log ?in|sign[- ]in|device|purchase)\b/,
    /\b(?:arrest(?:ed)?|warrant|court|bailiffs?|legal action|prosecut(?:ed|ion)|lawsuit|penalty|fine of|final (?:notice|warning|reminder))\b/,
    /\bnew (?:device|payee|log ?in)\b[^.?!]{0,60}\b(?:if (?:this|it) (?:was|wasn)|not you|cancel|visit|call)\b/,
  ],
  investment: [
    /\b(?:guaranteed|risk[- ]free|no risk|huge|high|amazing|daily) (?:returns?|profits?|income|earnings)\b/,
    /\b(?:double|triple|grow|multiply) your (?:money|savings|investment|pension)\b/,
    /\b(?:invest(?:ment|ing)?|trading)\b[^.?!]{0,60}\b(?:martin lewis|elon musk|famous|celebrity|secret|loophole|platform|opportunity|£|\d+%)\b/,
    /\b(?:martin lewis|elon musk|holly willoughby|david attenborough)\b/,
    /\b(?:work from home|earn)\b[^.?!]{0,30}(?:£|\$)\s?\d+[^.?!]{0,20}\b(?:day|week|hour|daily|weekly)\b/,
    /\bpension (?:release|review|unlock|transfer)\b/,
  ],
  hurry: [
    /\b(?:urgent(?:ly)?|immediately|right away|straight ?away|asap|act (?:now|fast)|hurry|last chance|before it'?s too late|as soon as possible)\b/,
    /\b(?:within|in the next) (?:the next )?(?:\d+|a few|one|two|twenty[- ]four) (?:minutes?|mins|hours?|hrs|days?)\b/,
    /\b(?:today|tonight|now) (?:or|otherwise)\b|\bends? (?:today|tonight|soon|midnight)\b|\bby (?:midnight|tonight|end of (?:the )?day)\b/,
    /\b(?:send|pay|transfer|need|do (?:it|this)|call|help)\b[^.?!]{0,40}\b(?:today|now|tonight|quickly|this morning|this afternoon)\b/,
  ],
  details: [
    /\b(?:confirm|update|verify|provide|enter|check|validate|supply)\b[^.?!]{0,30}\b(?:your )?(?:bank|card|account|personal|payment|billing|security|address)?\s?(?:details|information|identity|info|account)\b/,
    /\b(?:date of birth|mother'?s maiden name|national insurance number|sort code|account number|card number|passport number)\b/,
  ],
  pretending: [
    /\b(?:barclays|lloyds|hsbc|natwest|santander|halifax|nationwide|monzo|tsb|paypal|amazon|netflix|microsoft|apple|royal mail|evri|dpd|hermes|dhl|hmrc|dvla|dwp|gov\.?uk|nhs|bt|openreach|sky|virgin media|octopus energy|british gas|tv licensing|post office|action fraud|report fraud|whatsapp|facebook)\b/,
    /\b(?:your|the) (?:bank|fraud (?:team|department)|police)\b|\bpolice officer\b|\bdetective\b/,
  ],
  link: [
    /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|co|uk|net|org|info|xyz|top|link|click|site|online|shop|live|app|me|ly|gg)\b(?:\/\S*)?/,
    /\b(?:click|tap|press|follow|visit|use)\b[^.?!]{0,25}\b(?:link|here|below|website|button)\b/,
  ],
  stranger: [
    /\b(?:dear (?:customer|friend|sir|madam|valued|beneficiary|user|winner))\b/,
    /\b(?:wrong number|is this [a-z]+\?|nice to meet you|saw your (?:profile|number))\b/,
  ],
};

/** Works without internet. Finds the warning signs a fixed list of phrases can find. */
export const findSigns = (message: string): SignId[] => {
  const text = tidy(message);
  return SIGN_IDS.filter((id) => PATTERNS[id]?.some((pattern) => pattern.test(text)));
};

/** There is deliberately no "safe" here. */
export type Verdict = 'stop' | 'careful' | 'unsure';

export const verdictFor = (signs: readonly SignId[]): Verdict => {
  if (signs.some((id) => SIGNS[id].strong)) return 'stop';
  return signs.length > 0 ? 'careful' : 'unsure';
};

export const VERDICTS: Record<Verdict, { title: string; advice: string }> = {
  stop: {
    title: 'Stop. This looks like a scam.',
    advice: 'Don’t reply, press anything or pay. Ring them on a number you’ve always used.',
  },
  careful: {
    title: 'Be careful with this one.',
    advice: 'Don’t press anything in it. Check using a number you already trust.',
  },
  unsure: {
    title: 'We can’t be sure.',
    advice: 'Check using a number you already trust. Don’t use one from the message.',
  },
};

/** Known signs first, in a steady order, with nothing the app doesn't recognise. */
export const mergeSigns = (...lists: readonly (readonly string[])[]): SignId[] => {
  const all = new Set(lists.flat());
  return SIGN_IDS.filter((id) => all.has(id));
};

export const SCAM_QUESTIONS = [
  { id: 'handover', text: 'Did they ask you to move money, or hand something over?' },
  { id: 'code', text: 'Did they ask for a PIN, a password or a code?' },
  { id: 'hurry', text: 'Did they tell you to hurry, or to keep it secret?' },
] as const;

export const REPORT = {
  england: { who: 'Report Fraud', where: 'England, Wales and Northern Ireland', number: '0300 123 2040' },
  scotland: { who: 'Police Scotland', where: 'Scotland', number: '101' },
  text: '7726',
  bank: '159',
} as const;

/** True for anyone talking about a scam or asking whether something can be trusted. */
export const asksAboutScam = (said: string): boolean =>
  /\b(?:scams?|scammers?|scammed|fraud|fraudsters?|con artist|phishing|dodgy|suspicious|fake|is (?:this|it|that) (?:real|genuine|safe|legit)|can i trust)\b/.test(
    tidy(said),
  );
