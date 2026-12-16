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

AI features work offline straight away in **on-device mode**. For Claude-powered AI, run the
server in [`server/`](server/README.md) and set `EXPO_PUBLIC_UNICIRCLE_API_URL` (see `.env.example`).

Friends, messages and flatmate listings use real accounts on the chat server in
[`chat-worker/`](chat-worker/README.md), which runs on Cloudflare's free plan. Point the app at it
with `EXPO_PUBLIC_UNICIRCLE_CHAT_URL`. [`chat-server/`](chat-server/README.md) is the earlier Node
version of the same server, with the same API.

```bash
npm run typecheck
npm run export:web        # static web build in dist/
```

## App structure

There are six tabs. Each one shows data from the others, so the app feels like one companion
rather than a set of separate tools.

| Tab | What it's for | Core features |
|---|---|---|
| **Today** | What matters right now | Next class with room and countdown, one-tap **Record**, cards due, deadlines this week, study streak, exam readiness, unread messages, your next campus event |
| **Plan** | Time | **Smart Timetable**: week view, iCal sync, deadlines and exams on the calendar. **Assignment Manager**: coursework with steps, progress and AI guidance |
| **Study** | Learning | **AI Lecture Assistant** (record → transcript → summary, key points, flagged-important items, key terms, highlights), **Smart Study Tools** (flashcards with spaced repetition, quizzes), **Exam Preparation** (topics, confidence, revision plan, practice), **AI Study Assistant** |
| **Circle** | People | **Messages** and **Friends**, nothing else: no feed, no posts. Real accounts; messages arrive instantly over a live connection and still send after a dropped connection. Find students by name, course or university; friendships are mutual (both say yes), shown as friends in common. **Profiles** show name, university and course only. **Find flatmates** sits under Friends |
| **Money** | Student finance | Budget calculator: money coming in (Student Finance by term, job, family) against rent, groceries, bills, travel and other costs, plus a monthly saving. Shows what's **left each week for eating out and going out**, and lets you log that spending. Week, month and term views. Shows when the next Student Finance payment is roughly due |
| **Campus** | Place | **Campus Life**: events with RSVP, study spaces ranked by how busy they are, societies, key info and support. **Find flatmates**: match with students by budget, area, move-in date and lifestyle |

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
src/components/          UI kit, list items, timetable grid, friends panel
src/store/               Single persisted store (AsyncStorage) + actions + selectors
src/ai/index.ts          AI client: cloud server if configured, otherwise on-device
src/ai/local.ts          On-device engine: extractive summaries, terms, flashcards, quizzes,
                         retrieval Q&A, coursework guidance, revision planning
src/lib/ics.ts           iCalendar parser for university timetable feeds
src/lib/social.ts        Live connection to the chat server: account, friends, messages, listings
src/lib/money.ts         Budget maths: everything converted to monthly, then shown per week, month or term
src/lib/flatmates.ts     Flatmate matching: transparent score with reasons and clashes
src/data/                Types, sample semester, UK university list
server/                  Claude-backed AI server (keeps API keys off devices)
chat-worker/             Chat server on Cloudflare: accounts, friends, real-time messages, listings
chat-server/             The earlier Node version of the chat server (same API)
```

## What's real and what's still to do

- **Works now, on device:** timetable (manual entry and iCal), coursework, recording, the summaries, flashcards, quizzes and Q&A from the on-device engine, exam plans, and saving everything locally.
- **Needs the server:** Claude-quality summaries and explanations, plus transcription of native recordings, which also needs a speech-to-text provider (see `server/README.md`). The web build transcribes live using the browser's speech recognition.
- **Real accounts:** friends, messages and flatmate listings, through `chat-worker/`. An account lives on the device that made it (no password or sign-in yet), so clearing the browser's data loses it.
- **Demo data for now:** campus content (events, study-space busyness). A production version needs university sign-in, message moderation and reporting on the server, and campus data feeds for each university.
