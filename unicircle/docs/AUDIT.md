# UniCircle: technical audit against the master brief

18 December 2026, updated 24 December after the study number and smart reminders. Covers the app (`src/`), the chat server (`chat-worker/`, Cloudflare Workers and a
SQLite Durable Object), the AI server (`server/`, written but not deployed) and the old Node chat
server (`chat-server/`, no longer used).

Status words used below:

- **Works**: built, used in the live test app and covered by a test.
- **Partly**: built, but missing something the brief asks for.
- **Missing**: not built.
- **Misleading**: built, but it claims more than it does. These are fixed first.

## 0. Where things stand after stage 9 (23 December 2026)

All nine stages are built, tested and live on the test site, with payments in Stripe test mode
only. The six blockers in the summary below are fixed: honest AI labels (stage 1), start fresh by
default (stage 1), the photo setting hidden (stage 1), sign-in on a new phone (stage 1), backup and
sync (stage 4), and real AI with Plus subscriptions (stages 2 and 3).

| Stage | What it added |
| --- | --- |
| 1 | Honest labels, start fresh, new-phone sign-in, Download my data, clash warnings, server tests |
| 2 | UniCircle AI on Cloudflare Workers AI, monthly Free and Plus allowances, transcription |
| 3 | Plus with Stripe (test mode): checkout, restore, cancel, resume, webhooks |
| 4 | Backup and sync of study data |
| 5 | University communities, course and year groups, societies, private study groups |
| — | Strict privacy policy, automatic clean-up of old data, Apple privacy details |
| 6 | Notifications: messages, groups, friend requests, deadline reminders |
| 7 | Focus timer (Pomodoro) and timed mock exams with marking and results |
| 8 | Timetable link kept in sync by itself, "next class" notifications, a month calendar and repeating reminders, a Progress screen, sharing lecture notes, Money month by month, a UK GDPR record of processing (`docs/RECORD_OF_PROCESSING.md`) |
| 9 | Money rebuilt around one number, "safe to spend today": real balance, dated rent and bills, food kept back, the exact day money lands. The weekly budget and spending categories are gone |
| 10 | "Study today", a second number worked out from deadlines, classes and days off. Both numbers on Today, one box that adds anything, one suggestion at a time, study and money reminders, holidays that pause weekly classes, one-tap usual buys, bills spotted from spending |

**Still to do**

- Apple in-app purchase, and the App Store build (needs the Apple Developer Program, $99 a year).
  That build also turns on message notifications in the iPhone app.
- Try on a real iPhone: notifications, recording and transcription.
- Move the in-app (Playwright) checks into the repo.
- Events, photo and file sharing in chats, location sharing.
- Owner actions: the Stripe test key in Cloudflare, the Workers AI paid plan before real students
  use AI, the ICO fee, a name for "Who we are" in the privacy policy and the record of processing,
  and saved copies of each processor's data processing agreement (listed in the record).

**Risks**

- Sync keeps the latest change by the phone's clock, so a phone with the wrong time can win.
- Messages aren't end-to-end encrypted (the server can read them, as with most chat apps).
- Workers AI's free allowance is small; heavy use needs the paid plan (about $5 a month).
- AI marking of written answers is a guide, not an examiner, and the app says so.
- Accounts inactive for 2 years are deleted automatically (as the privacy policy says).
- One Durable Object holds all social data: fine for a beta, shard by university later.
- The Stripe account is shared with another project; its webhook also receives UniCircle events.
- The study number starts from a guess at how long each piece of work takes. It says it's a guess, and
  students can correct it, but it hasn't been checked against real students' hours yet.
- Class and repeating-reminder notifications are planned 8 days ahead and refreshed each time the
  app opens, so someone who doesn't open the app for over a week stops getting them.
- A linked university timetable is fetched by the server for the web app only (phones fetch it
  themselves). The link isn't stored on the server, but it passes through it.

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
| Study streaks and progress | Partly | Streak, focus minutes and mock exam scores; no chart over time yet | P2 |
| Notifications | Works | **Stage 6**: messages, groups, friend requests, deadlines and the focus timer, each switchable. Web push tested; delivery to a real iPhone not yet tried | |

### Plan

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Weekly calendar | Works | Paper-style timetable grid | |
| Daily and monthly calendar | Missing | Week view only | P2 |
| Lecture timetable | Works | | |
| Assignment and exam deadlines | Works | Coursework tab, exams in Study | |
| Recurring events | Partly | Classes repeat weekly; reminders and other events don't repeat | P2 |
| Calendar synchronisation | Partly | One-off import from a university iCal link; no ongoing refresh | P1 |
| Timetable conflict detection | Works | **Stage 1**: clashing classes are flagged | |
| Deadline reminders | Works | **Added in stage 6**: the day before and 2 hours before; the phone apps set them on the phone (not yet tried on a real iPhone) | |

### Study

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Interactive flashcards | Works | | |
| Spaced repetition | Works | | |
| Multiple-choice quizzes | Works | | |
| Timed mock exams | Works | **Added in stage 7**: made from a module's notes by UniCircle AI (or on the phone), sat against the clock, handed in when time's up, marked (multiple choice on the phone, written answers by AI against a mark scheme), results with model answers | |
| Study sessions and focus timer | Works | **Added in stage 7**: rounds with short and long breaks, pause, ending early, keeps time with the app closed, logs minutes per module, counts towards the streak, notifies when a round ends | |
| Personal progress analytics | Partly | Exam readiness, quiz and mock exam scores, focus minutes today and this week; no trends yet | P2 |
| AI study assistant | Works | **Stage 2**: UniCircle AI answers from the student's notes with quotes; when it can't run, the phone's tool is labelled "Ask your notes" | |
| Revision planning | Works | Day-by-day plan per exam: by UniCircle AI on Plus, by rules on the phone on Free | |

### UniCircle AI

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Upload permitted lecture recordings | Works | **Stage 2**: sent for transcription and not kept on the server | |
| Transcription with timestamps | Works | **Stage 2**: Workers AI Whisper, charged by real length. The iPhone recording setting isn't tried on a real phone yet; very long recordings (over 2 hours or 25 MB) aren't supported | |
| Summaries, key topics, flashcards, quizzes | Works | **Stage 2**: UniCircle AI, with honest labels when the phone's own tools are used instead | |
| Revision packs, source-linked explanations | Works | **Stage 2**: revision packs on Plus; answers quote the notes they came from | |
| Editable and exportable notes | Partly | Notes are editable; export only through the full data export (stage 1) | P2 |
| Monthly AI usage limits | Works | **Stage 2**: counted on the server per month, separate Free and Plus allowances, nothing unlimited | |

### Circle

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Friends-only network, no follower counts | Works | | |
| Friend requests | Works | | |
| University-only access | Works | Proved by a code sent to a university email | |
| Communities; course, year and class group chats | Works | **Stage 5**: university community, course and year group, societies, private study groups. No followers or popularity counts | |
| Private messaging | Works | Real time, tested with long messages | |
| Group messaging | Works | **Stage 5**: live, with unread counts, muting, reporting and removal | |
| Photo and document sharing | Missing | Needs file storage and photo checks | P2 |
| Events and societies | Partly | Societies added in stage 5; events not yet | P2 |
| Reporting, blocking, moderation | Works | Word filter, report, block, auto-pause after 3 reporters, admin suspend | |
| Privacy controls | Works | The photo setting is hidden until photos are shared (stage 1); online status is shown to friends only | |

### Money

| Brief item | Status | Notes | Priority |
| --- | --- | --- | --- |
| Budgeting | Works | "Safe to spend today" (stage 9) replaced the weekly budget and categories, at the owner's request | |
| Monthly overview | Works | Month by month: food shops and everything else | |
| Rent and bill tracking | Works | Each with a date and how often it repeats | |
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

**Stage 3**, Stripe test mode: Free (£0), Plus (£4.99 a month or £39.99 a year), decided on the
server from Stripe's records, with restore, cancel at period end, resume and Stripe's billing page.
Live payments are off. Apple in-app purchase for the iPhone app isn't built (decision B).

## 3. Platform and backend audit

| Brief requirement | Today | Gap and plan | Priority |
| --- | --- | --- | --- |
| Production-ready authentication | Device token plus a university-email code. No passwords are stored | **Stage 1**: sign in on a new phone with the same email code | Works |
| PostgreSQL | SQLite in a Cloudflare Durable Object | **Keep SQLite.** It's real SQL, strongly consistent, already live, free and inside the existing stack. Postgres would add a hosted database, a connection pooler and cost, for no gain at beta size. Revisit past about 20,000 active students (shard by university) | — |
| Row-level security | Every read and write goes through server methods that check same university, blocks, suspension and admin | Covered by the safety tests (now in the repo). Keep it this way: no direct database access from the app | Works |
| Secure file storage | None | Needed for shared photos, documents and audio. Use Cloudflare R2, private, with signed links | P2 |
| Server-side API | Yes, for social features and study data | **Stage 4**: backup and sync of study data; a new phone gets it back | Works |
| AI integration | Cloudflare Workers AI | **Stage 2**. The provider layer is ready for OpenAI | Works |
| Payments | Stripe, test mode only | **Stage 3**. Live payments stay off until you say so. Apple in-app purchase needs the Apple Developer Program | Partly |
| Push notifications | Web push and Expo push | **Stage 6**. Message notifications in the iPhone app need the App Store build (Expo project and Apple account) | Partly |
| Error monitoring | App errors reported to our own server | Message and place only, kept 90 days | Works |
| Analytics | None | Privacy-friendly counts on our own server (no third-party trackers), so the App Store label stays "no tracking" | P2 |
| Account deletion | Works | Profile → Delete account clears the server and the phone | |
| Data export | Profile → Download my data | **Stage 1**, extended at every stage since | Works |
| UK GDPR | Privacy policy, rights, ICO, deletion | Export added in stage 1. Still needs a record of processing and data processing agreements with Cloudflare and Brevo (both offer standard ones) | P1 |
| Automated tests | 14 server suites in `chat-worker/test` (`npm test`) | The in-app checks (Playwright) run from outside the repo; moving them in is still to do | Partly |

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
| 1 | Honest AI labels, start fresh by default, hide the photo setting, sign-in on a new phone, data export, timetable clash warnings, server tests in the repo | Nothing |
| 2 | Server-side plans, entitlements and monthly usage counters; real AI behind them (summaries, flashcards, quizzes, Ask, transcription with timestamps); error logging | Decision A |
| 3 | Plus subscriptions on the website (Stripe test mode, then live): checkout, restore, cancel, webhooks verified on the server | Decision C |
| 4 | Encrypted backup and sync of study data, so a new phone gets everything back | — |
| 5 | Group chats (course, year, class) and communities | Decision D |
| 6 | Notifications: deadline reminders, messages, next class | Apple Developer account for iPhone |
| 7 | Focus timer, timed mock exams, progress analytics, month view, events | — |

All seven stages are done, and stage 8 added progress over time, the month view and the "next
class" notification (section 0). Left over from this plan: events.

## 7. Known risks

- **Single Durable Object.** All social data lives in one object. That's fine for a beta, but it's
  one place to fail and one throughput limit. Plan to shard by university later.
- **Study data only on the phone**: fixed in stage 4 (backup and sync, once the university email is
  confirmed). Recordings, Money and photos still stay on the phone only.
- **The Money number is only as good as what's typed in.** The balance isn't read from the bank: that
  needs an FCA-authorised open banking provider, which costs money. The app says how old the balance
  is after three days and asks for a new one after seven.
- **Email delivery.** Codes go through Brevo's free plan, so heavy use could hit its daily limit.
  Rotate the Brevo key that appeared in an earlier tool log.
- **App Store.** Selling Plus inside the iPhone app with Stripe would be rejected; use in-app
  purchase there (decision B).
- **AI cost.** Workers AI's free allowance is daily. Monthly limits are enforced on the server
  (stage 2), but real use needs the Workers AI paid plan.
- **Old services.** The old Render chat service and its Key Value store were deleted on
  20 December 2026, with the owner's OK. Render now only hosts the web version.
