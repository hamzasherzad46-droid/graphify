# Everwell

A daily companion app for older adults in the UK. It helps with moving, remembering things, and coping with technology and scams.

**Nothing here is ready for the public yet.** The movements, safety questions and health pages are drafts based on NHS and charity pages, and no clinician has approved them. The scam news is a draft too. Release builds hide everything unapproved. `npm run check:release` lists what's left.

## Try it

```sh
npm install
npm run web                # in a browser
EXPO_PUBLIC_MODE=preview npm run web   # with the drafts showing, and an example to look around
```

On a phone, speech, reminders and payments need a development build (`npx expo run:ios` or `npx expo run:android`). Expo Go doesn't include them.

## How it's put together

| Folder | What's in it |
| --- | --- |
| `src/content` | Every movement, safety question, page, guide, lesson and alert, with its source and who approved it |
| `src/rules` | The fixed rules that choose movements, build the day's plan and spot scams. No AI |
| `src/ai` | Decides what the phone can answer itself, and what goes to the AI |
| `src/screens`, `src/ui` | The screens and the parts they share |
| `supabase` | The server: one function that asks the AI, and the database |
| `tests` | Rules, server, phone permissions and a walk through every screen |

These hold everywhere:

- Fixed rules choose movements. The AI is never asked to.
- The AI never answers a health question. Rules catch most of them first, and a check on its answers catches the rest.
- The scam check never says something is safe.
- What someone tells the app stays on their phone unless they turn on backup.
- The phone rings its own reminders, so they work with no internet and the server never sees when they're due.
- The AI key is only ever on the server.

## How it sounds

Everwell has its own recorded voice, so it sounds the same on every phone and works with no internet. He's "Lewis" from [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). The Voice screen says he was made by a computer.

- `assets/voice` holds every line, and `src/voice/lines.ts` decides which recordings make up a screen.
- Words people write themselves can't be recorded first. The phone reads those, in the most natural British man's voice it has (`src/voice/voices.ts`).
- After changing any words, run the three commands at the top of `scripts/voice-lines.mjs` and `scripts/make-voice.py`. Only new lines are recorded. Until then, the phone reads them.

## How it looks

Everything visual is in `src/ui/theme.ts`.

- White cards on a pale grey page, near-black words, a black main button and one yellow. Red is only for Stop and warnings.
- One job on each screen. Listen and Ask stay in the top corner, and the way back is in the other one.
- Five tabs: Today, Exercise, Reminders, Scams and Tech. They step aside while someone is part-way through something.
- The typeface is Google Sans Flex (SIL Open Font Licence).
- The icons in `src/ui/icons.ts` are from Phosphor Icons (MIT licence), and never appear without a word beside them.
- Real photographs only. No drawings of people, and no pictures made by AI.

`tests/theme.test.ts` keeps every text colour at 7:1 contrast or better.

## Checks

```sh
npm run typecheck
npm test                   # rules, server and phone permissions
npm run test:database      # who can read what; needs Postgres 15 or newer installed
npm run preview:web && npm run test:browser    # every screen, at four sizes
npm run release:web && npm run test:release    # nothing unapproved gets out
npm run check:release      # what's left before launch
```

The browser checks need Playwright with Chromium.

## Approving content

Each item has a `signOff`. Once someone has read it and is happy, fill it in:

```ts
signOff: { name: 'Their name', role: 'physiotherapist', registration: 'PH000000', date: '2027-01-15' }
```

- **Movements and sessions:** a physiotherapist.
- **Safety questions and health pages:** a GP, nurse or pharmacist.
- **Guides:** someone follows the steps on a real device and fills in `checked`, then an editor signs it off.
- **Scam news:** a person writes each story from the official source. They go in the `scam_alerts` table with no links, and at most one new one a week. `kind` is `latest` or `trickiest`, and the trickiest have to say why they fool people. The stories in `src/content/alerts.ts` are drafts with a `page` address to check them against.
- **Photos:** add the licence to `src/content/photos.ts`. All but one are from the Centre for Ageing Better's free image library (CC0).

The release check asks for everything to be looked at again after a year.

## Setting up the server

1. Create a Supabase project in London (`eu-west-2`).
2. In its settings, allow anonymous sign-ins, set email codes to six digits, and turn off "Secure email change". Use `supabase/templates/code.html` for both the magic link and change of email messages. They must contain `{{ .Token }}`.
3. Connect your own email sender. The built-in one is only meant for testing.
4. Then:

```sh
npx supabase link
npx supabase db push
npx supabase secrets set ANTHROPIC_API_KEY=...
npx supabase functions deploy ai
```

5. Build the app with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY`. Use the **publishable** key. Anything starting `EXPO_PUBLIC_` can be read by anyone who has the app.

| Server setting | If you leave it out | What it does |
| --- | --- | --- |
| `AI_DAILY_LIMIT` | 20 | Questions for each person, each day |
| `AI_MONTHLY_DOLLARS` | 2.5 | The most each person can cost in a month |
| `AI_EVERYONE_DAILY_DOLLARS` | 20 | The most everyone together can cost in a day |
| `AI_MODEL` | `claude-opus-5-6` | The model |

The model above needs 30-day data retention, so Anthropic may hold photos and questions for up to 30 days. The app says so under Privacy. If you agree zero retention with Anthropic, use `claude-opus-5-5` and change that line.

If the model declines a question, an older one is tried automatically. The cost counted allows for that.

## Payments

`everwell_monthly`, at £7.99 a month, has to be created in App Store Connect and Google Play. The app shows the price, the renewal date and how to cancel before anyone pays.

The app checks the subscription with the shop on the phone. The server doesn't check it yet.

## Reminders

`src/rules/reminders.ts` works out dates and times, and turns "ring the surgery tomorrow at 9" into a reminder. `src/lib/alarms.ts` hands them to the phone. In a browser they only come up while the page is open.

Still to check on real phones: that they ring with the app closed, after a restart, and on time on Android. Android may hold one back for a few minutes to save battery.

## Not built

- Push notifications for scam alerts. They appear on Today when the app is opened.
- Checking a subscription on the server.
- Everything on the "parked for later" list, such as mental wellbeing and dementia support.
