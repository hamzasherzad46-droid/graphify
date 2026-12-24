# UniCircle

A university companion for UK students: timetable, lectures, revision, coursework, friends and
campus life in one app. Built with Expo (React Native) for iOS and Android, plus a web build.

![UniCircle screens](docs/screenshots/overview.png)

![UniCircle in dark mode](docs/screenshots/overview-dark.png)

## Run it

```bash
npm install
npx expo start            # press i (iOS simulator), a (Android) or w (web)
```

Recording lectures uses `expo-audio`, which is included in Expo Go. For store builds use EAS
(`npx eas-cli@latest build`).

Accounts, friends, messages, groups, backup and sync, notifications, UniCircle AI and Plus all
run on the server in [`chat-worker/`](chat-worker/README.md) (Cloudflare Workers with a SQLite
Durable Object). Point the app at it with `EXPO_PUBLIC_UNICIRCLE_CHAT_URL`. Its tests run with
`cd chat-worker && npm test`. Without a server the study tools still work on the phone, and the
app says they aren't AI.

[`server/`](server/README.md) is an earlier AI server, not deployed; profile photo checks use it
when `EXPO_PUBLIC_UNICIRCLE_API_URL` is set. [`chat-server/`](chat-server/README.md) is the earlier
Node chat server, no longer used.

```bash
npm run typecheck
npm run export:web        # static web build in dist/
```

## App structure

There are six tabs. Each one shows data from the others, so the app feels like one companion
rather than a set of separate tools.

| Tab | What it's for | Core features |
|---|---|---|
| **Today** | What matters right now | Two numbers: **safe to spend** and **study today**. One box that adds anything you type (“£6 lunch”, “essay due fri 5pm 2000 words”, “can I afford £40”). One suggestion when there's something worth asking. Next class with room and countdown, one-tap **Record**, cards due, deadlines this week, study streak, exam readiness, unread messages, your next campus event |
| **Plan** | Time | **Timetable** week grid with clash warnings, a university timetable link (iCal) kept in sync by itself. **Calendar**: a month view with classes, deadlines, exams and reminders on each day. **Coursework** with steps and progress. Reminders that can repeat every day or every week. **Holidays** pause weekly classes and their reminders |
| **Study** | Learning | A **study plan**: how long to study today so nothing gets crammed. **Lectures**: record, transcript, summary, key points, key terms, starred lines, and sharing the notes. **Flashcards** with spaced repetition, **quizzes**, **exam prep**, **UniCircle AI** (Ask), a **focus timer** (Pomodoro), **timed mock exams** with marking, and a **Progress** screen (streak, focus time, scores, cards known) |
| **Circle** | People | **Messages**, **Groups** (university community, course and year groups, societies, private study groups) and **Friends**. Real accounts, verified by a university email code; messages arrive instantly. Profiles show name, university and course only. No feed, followers or popularity counts. **Find flatmates** sits under Friends |
| **Money** | Student finance | One number: **safe to spend today**. It's worked out from your bank balance (typed in), rent and bills on their dates, food money, and the exact day your next loan or wages land. **Can I afford it?** for any price, food week by week, what's coming up, and what would fix it when money is short. Also savings, month by month, and links to railcards, discounts and Student Finance |
| **Campus** | Place | Your university's campus on UniCircle's own map, with walking directions and the nearest café, food, shop and cash machine |

Global surfaces:

- **Ask AI** (sparkle button) is a modal you can open from Today, Study, any lecture or an exam. It can answer from all your lectures or just one.
- **Record** is a modal. It's prefilled with the module of your current class.
- **Add** is a single modal that handles classes, coursework, modules, exams, pasted lecture notes and calendar sync.

### How the features connect

- A **lecture** belongs to a module. It feeds its summary, flashcards, quiz and AI answers, and your highlights are added to the generated cards.
- **Exam prep** pulls in that module's decks and quizzes. Revision tasks count towards your streak, which shows on Today.
- Adding **coursework** builds a step-by-step plan straight away. Deadlines appear on Today, in Plan's week view and in Coursework.
- **Profiles and flatmates are one system.** If someone has a flatmate listing, it's linked from their profile, and listings show friends you share. The listing is where personal details go (bio, lifestyle, interests). Profiles stay plain.
- **Find flatmates** (from Campus or Today) scores each listing against your flatmate profile out of 100, and shows the reasons and any clashes. Anyone can message a student who has a flatmate listing up; otherwise messaging is between friends.

## Design

- **Palette:** off-white canvas `#F7F6F2`, deep navy `#0E1A3A` for ink and hero cards, soft lavender `#C9C2F2` / `#ECE9FB` for surfaces, and electric blue `#3D5BFF` used sparingly for "now" and actions.
- **Type:** system sans-serif (SF Pro on iOS, Roboto on Android) with heavy, tightly tracked headings and 15 pt body text.
- **Shape and motion:** 22 pt rounded cards with soft shadows, a floating pill tab bar, spring-scale presses with haptics, fade-and-lift entrances, a sliding segmented control, 3D flip flashcards and a live waveform.
- **Social tone:** private by default. No feed, no likes, no follower counts.

- **Dark mode:** follows the phone's setting by default; override it in Profile → Appearance (System / Light / Dark). The dark theme uses a deep blue-black canvas `#0B0F1C`, lifted indigo hero cards and softened accents.

Tokens live in `src/lib/theme.ts` and components in `src/components/ui.tsx`.

## Code map

```
src/app/                 Expo Router screens (tabs + modals + detail screens)
src/components/          UI kit, list items, timetable grid, month calendar, friends panel
src/store/               Single persisted store (AsyncStorage) + actions + selectors
src/ai/index.ts          AI client: UniCircle AI on the server, otherwise the on-device tools
src/ai/local.ts          On-device tools: extractive summaries, terms, flashcards, quizzes, Q&A
src/lib/ics.ts           iCalendar parser; calendar-sync.ts keeps a linked timetable up to date
src/lib/social.ts        Live connection to the server: account, friends, messages, groups
src/lib/sync.ts          Backup and sync of study data
src/lib/push.ts          Notifications; reminders.ts plans deadline, class and focus reminders
src/lib/focus.ts         Focus timer; mock.ts marks timed mock exams
src/lib/progress.ts      Progress maths: streak, focus by day, scores, flashcard levels
src/lib/safe-spend.ts    "Safe to spend today": the maths behind the Money tab, tested in test/
src/lib/study-number.ts  "Study today": the maths behind the study plan, tested in test/
src/lib/smart.ts         Study and money reminders: when, how often and what they say
src/lib/quick-add.ts     Understands what's typed into the box on Today
src/lib/spend-habits.ts  Usual buys, bills that aren't counted yet, what food really costs
src/lib/classes.ts       Which classes are on, holidays, and the free time between them
src/lib/money.ts         Names, dates and totals for Money, including month by month
src/lib/flatmates.ts     Flatmate matching: transparent score with reasons and clashes
src/data/                Types, UK university list, campus locations, sample semester
chat-worker/             The server: accounts, messages, groups, AI, Plus (Stripe), sync, push
docs/                    Audit, App Store notes, UK GDPR record of processing
```

## How "safe to spend today" works

It isn't the balance divided by the days to payday. `src/lib/safe-spend.ts` checks **every day** up to
the last payday it knows about, plus four weeks after it, and finds the most that can be spent every
day without any of them running short of food or bill money. The tightest day sets the number.

- Bills come off as soon as they're due. Money in counts only once the student says it has landed.
- Money that isn't certain is shown but never counted. An overdraft counts only if it's switched on.
- A new balance shows by itself which bills have gone out: the best match is filled in, to confirm.
- Everything rounds down. If food can't be covered, it says so, with the day and the gap.
- It all stays on the phone. There's no bank connection.

`npm test` checks worked examples, then lives out 2,000 made-up students day by day: spending the
number never leaves a day short, and spending a little more does.

## How "study today" works

`src/lib/study-number.ts` finds the smallest number of minutes a day that gets every deadline and exam
done in time, around classes, days off and the most the student wants to do in a day.

- Hours left come from the kind of work, its word count, its weight, steps ticked off and time on the
  focus timer. It's a guess until the student corrects it, and it says which.
- It says what skipping today would cost, and it's honest when the work doesn't fit.
- Days off are kept unless a deadline can't be met without one.

The tests live out 1,500 made-up students who do what it says (everything's done in time, and the
number never goes up) and 300 who skip days (the number is what it said it would be).

## How smart reminders work

At most one study reminder a day, in a free gap between classes, naming the next thing to do. Unless
something is due soon, ignored ones thin out instead of nagging. Money reminders are off until switched
on, at most one a day and three a week. Both are planned on the phone. The web version needs the server to send them, so money
ones carry no amounts and no names there.

## What's real and what's still to do

- **Works now** (on the test site, with tests): everything in the table above, sign-in on a new
  phone, backup and sync, notifications on the web, Download my data and Delete account.
- **Test mode only:** Plus payments through Stripe. Live payments stay off until the owner says so.
- **Needs the Apple Developer Program:** the App Store build, in-app purchase on iPhone, and
  notifications in the iPhone app.
- **Not built yet:** campus events, and photo and file sharing in chats.

See [`docs/AUDIT.md`](docs/AUDIT.md) for the full picture, risks and owner actions.
