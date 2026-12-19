# UniCircle: technical audit against the master brief

18 December 2026. Covers the app (`src/`), the chat server (`chat-worker/`, Cloudflare Workers and a
SQLite Durable Object), the AI server (`server/`, written but not deployed) and the old Node chat
server (`chat-server/`, no longer used).

Status words used below:

- **Works**: built, used in the live test app and covered by a test.
- **Partly**: built, but missing something the brief asks for.
- **Missing**: not built.
- **Misleading**: built, but it claims more than it does. These are fixed first.

## 1. Summary

The app is a solid single-user organiser with real friends and messaging on top. The timetable,
coursework, flashcards, quizzes, money and campus map all work offline on the phone. Friends,
messages, flatmate listings, university-email verification, blocking, reporting and the admin
tools run on the server and are tested.

Six things stand between this and a controlled beta:

1. **Misleading AI labels.** Without a cloud AI server, the built-in study engine picks sentences
   from the student's own notes. That's useful, but the app calls it "AI".
2. **Sample data by default.** New students start with a made-up semester unless they untick it.
3. **A setting that does nothing.** The profile photo "Friends / Everyone" choice has no effect,
   because photos never leave the phone.
4. **No sign-in on a new phone.** Verifying on a new phone makes a fresh account, so friends and
   messages are left behind.
5. **No copy anywhere but the phone.** Timetable, notes, flashcards and money exist only on the
   phone. There's no backup, and before this audit there was no data export.
6. **No real AI connected, and no subscriptions.** These two need decisions that cost money (see
   section 5).

## 2. Feature audit by area

Priority: **P0** blocks a beta, **P1** is needed for a good beta, **P2** can follow.

### Today

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Personalised daily dashboard | Works | Greeting, next class, priorities, reminders, today's classes | |
| Next lecture and countdown | Works | Counts down, then fills while on | |
| Daily tasks and priorities | Works | Built from coursework, flashcards due, revision plans and classes | |
| Upcoming deadlines | Works | Inside priorities; full list in Plan → Coursework | |
| Study streaks and progress | Partly | Streak shown; no progress over time | P2 |
| Notifications | Missing | No push or local notifications | P1 |

### Plan

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Weekly calendar | Works | Paper-style timetable grid | |
| Daily and monthly calendar | Missing | Week view only | P2 |
| Lecture timetable | Works | | |
| Assignment and exam deadlines | Works | Coursework tab, exams in Study | |
| Recurring events | Partly | Classes repeat weekly; reminders and other events don't repeat | P2 |
| Calendar synchronisation | Partly | One-off import from a university iCal link; no ongoing refresh | P1 |
| Timetable conflict detection | Missing | **Added in stage 1** | P1 |
| Deadline reminders | Works | **Added in stage 6**: the day before and 2 hours before; the phone apps set them on the phone (not yet tried on a real iPhone) | |

### Study

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Interactive flashcards | Works | | |
| Spaced repetition | Works | | |
| Multiple-choice quizzes | Works | | |
| Timed mock exams | Works | **Added in stage 7**: made from a module's notes by UniCircle AI (or on the phone), sat against the clock, handed in when time's up, marked (multiple choice on the phone, written answers by AI against a mark scheme), results with model answers | |
| Study sessions and focus timer | Works | **Added in stage 7**: rounds with short and long breaks, pause, ending early, keeps time with the app closed, logs minutes per module, counts towards the streak, notifies when a round ends | |
| Personal progress analytics | Partly | Exam readiness and quiz scores only | P2 |
| AI study assistant | **Misleading** | Without the AI server, "Ask AI" quotes the student's notes. **Relabelled in stage 1** | P0 |
| Revision planning | Partly | Day-by-day plan per exam, made by rules on the phone | P1 |

### UniCircle AI

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Upload permitted lecture recordings | Partly | Records on the phone with a permission reminder; no upload | P1 |
| Transcription with timestamps | Missing | Live captions on the web only; the server returns 501 | P1 |
| Summaries, key topics, flashcards, quizzes | **Misleading** | Real AI only if `server/` is deployed (it isn't); otherwise the phone picks sentences. **Relabelled in stage 1** | P0 |
| Revision packs, source-linked explanations | Missing | | P2 |
| Editable and exportable notes | Partly | Notes are editable; export only through the full data export (stage 1) | P2 |
| Monthly AI usage limits | Missing | Needs the AI provider decision and server-side counting | P1 |

### Circle

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Friends-only network, no follower counts | Works | | |
| Friend requests | Works | | |
| University-only access | Works | Proved by a code sent to a university email | |
| Communities; course, year and class group chats | Missing | Communities were removed earlier at the owner's request. The brief asks for them back | P1 |
| Private messaging | Works | Real time, tested with long messages | |
| Group messaging | Missing | | P1 |
| Photo and document sharing | Missing | Needs file storage and photo checks | P2 |
| Events and societies | Missing | | P2 |
| Reporting, blocking, moderation | Works | Word filter, report, block, auto-pause after 3 reporters, admin suspend | |
| Privacy controls | **Misleading** | Photo "Friends / Everyone" does nothing because photos stay on the phone. **Hidden in stage 1** until photos are shared | P0 |

### Money

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Budgeting, categories | Works | Weekly budget worked out from income, rent and bills | |
| Monthly overview | Partly | Weekly view; monthly totals only in the budget | P2 |
| Rent and bill tracking | Works | Budget lines | |
| Savings goals | Works | | |

### Campus

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Interactive campus maps | Works | Own map for all 163 UK universities, walking directions | |
| Libraries, cafés, facilities | Works | Nearest café, food, shop, cash machine, library and more | |
| Lecture-room locations | Partly | Buildings by name from OpenStreetMap; rooms aren't mapped | P2 |
| University events | Missing | | P2 |
| Location sharing with consent | Missing | Your location never leaves the phone today | P2 |

### Subscriptions

All **Missing**: plans, server-side entitlements, usage counting, payments, restore and
cancellation. This is P1 and depends on decisions B and C in section 5.

## 3. Platform and backend audit

| Brief requirement | Today | Gap and plan | Priority |
| --- | --- | --- | --- |
| Production-ready authentication | Device token plus a university-email code. No passwords are stored | No sign-in on a second phone. **Stage 1** adds email-code sign-in to an existing account | P0 |
| PostgreSQL | SQLite in a Cloudflare Durable Object | **Keep SQLite.** It's real SQL, strongly consistent, already live, free and inside the existing stack. Postgres would add a hosted database, a connection pooler and cost, for no gain at beta size. Revisit past about 20,000 active students (shard by university) | — |
| Row-level security | Every read and write goes through server methods that check same university, blocks, suspension and admin | Covered by the safety tests (now in the repo). Keep it this way: no direct database access from the app | Works |
| Secure file storage | None | Needed for shared photos, documents and audio. Use Cloudflare R2, private, with signed links | P2 |
| Server-side API | Yes, for social features | Study data has no server copy. Encrypted backup and sync is the next big piece | P1 |
| AI integration | `server/` (Claude) written, not deployed | Decision A | P1 |
| Payments | None | Decisions B and C | P1 |
| Push notifications | None | Expo push service (free); needs the Apple Developer account for iPhone | P1 |
| Error monitoring | None | Turn on Cloudflare Workers logs (free) and add a small app-crash report endpoint | P1 |
| Analytics | None | Privacy-friendly counts on our own server (no third-party trackers), so the App Store label stays "no tracking" | P2 |
| Account deletion | Works | Profile → Delete account clears the server and the phone | |
| Data export | Missing | **Stage 1** adds Profile → Download my data | P0 |
| UK GDPR | Privacy policy, rights, ICO, deletion | Export added in stage 1. Still needs a record of processing and data processing agreements with Cloudflare and Brevo (both offer standard ones) | P1 |
| Automated tests | Test scripts lived outside the repo | **Stage 1** moves the server tests into `chat-worker/test` with `npm test` | P0 |

## 4. Quality requirements

| Requirement | Finding |
| --- | --- |
| No fake buttons | One non-functional control (photo audience), hidden in stage 1. No dead buttons found |
| No demo data in production | The sample semester was on by default. **Stage 1:** "Start fresh" is the default, and the sample is clearly labelled as made up. The App Review demo students exist only inside the reviewers' sandbox |
| No placeholder AI shown as real AI | Fixed in stage 1 (see above) |
| Loading, empty and error states | Present on the main screens; checked across the six tabs |
| Form validation | Names, courses and listings are filtered; money and dates are validated |
| Mobile and desktop | Tested at 320, 393 and desktop widths, in light and dark |
| Private information | Emails are kept only as a keyed fingerprint; location and recordings stay on the phone |

## 5. Decisions needed from the owner

| | Decision | Options | Recommendation |
| --- | --- | --- | --- |
| A | AI provider | **Cloudflare Workers AI**: already in your Cloudflare account, has a free daily allowance, and includes Whisper transcription with timestamps. **OpenAI**: the brief's choice; needs a paid API key | Workers AI for the beta, because it's free and needs no new account. Keep the code provider-neutral so OpenAI can be swapped in |
| B | Payments on iPhone | Apple requires in-app purchase for digital subscriptions sold inside an iPhone app. That needs the Apple Developer Program ($99 a year) | Wait until you join the program |
| C | Payments on the website | Stripe is already connected. It can sell Plus at £4.99 a month or £39.99 a year on the website, in test mode first | Build it in Stripe test mode, so no real money moves until you say so |
| D | Communities and group chats | You asked for these to be removed earlier; the brief asks for them back | Bring back group chats for course, year and class, which are private to verified students at the same university |

## 6. Staged plan

| Stage | Scope | Needs |
| --- | --- | --- |
| 1 (this round) | Honest AI labels, start fresh by default, hide the photo setting, sign-in on a new phone, data export, timetable clash warnings, server tests in the repo | Nothing |
| 2 | Server-side plans, entitlements and monthly usage counters; real AI behind them (summaries, flashcards, quizzes, Ask, transcription with timestamps); error logging | Decision A |
| 3 | Plus subscriptions on the website (Stripe test mode, then live): checkout, restore, cancel, webhooks verified on the server | Decision C |
| 4 | Encrypted backup and sync of study data, so a new phone gets everything back | — |
| 5 | Group chats (course, year, class) and communities | Decision D |
| 6 | Notifications: deadline reminders, messages, next class | Apple Developer account for iPhone |
| 7 | Focus timer, timed mock exams, progress analytics, month view, events | — |

## 7. Known risks

- **Single Durable Object.** All social data lives in one object. That's fine for a beta, but it's
  one place to fail and one throughput limit. Plan to shard by university later.
- **Study data only on the phone** until stage 4. A lost phone loses notes.
- **Email delivery.** Codes go through Brevo's free plan, so heavy use could hit its daily limit.
  Rotate the Brevo key that appeared in an earlier tool log.
- **App Store.** Selling Plus inside the iPhone app with Stripe would be rejected; use in-app
  purchase there (decision B).
- **AI cost.** Workers AI's free allowance is daily. Plus limits must be enforced on the server
  before AI is opened to everyone.
- **Old services.** The old Render chat service and Key Value store are still running; delete them
  once the owner confirms.
