# UniCircle chat server (Cloudflare Workers)

Accounts, friends, real-time messages and flatmate listings for UniCircle, on Cloudflare's free
plan. It speaks the same HTTP and WebSocket protocol as `../chat-server` (the earlier Node version
on Render), so the app works with either: set `EXPO_PUBLIC_UNICIRCLE_CHAT_URL` to the one you use.

- One Durable Object (`Hub`) holds every open connection, so messages go straight from one phone to
  the other.
- Data lives in the object's SQLite database: accounts in `users`, the last 1,000 messages of each
  conversation in `messages`, rate limits in `limits`.
- Between messages the object sleeps. Keep-alive pings are answered without waking it, and data is
  read only when needed.
- Connections that stop answering for 75 seconds (a locked phone) are closed, and friends see that
  person go offline within about two minutes.

## Run locally

```sh
npm install
npx wrangler dev --port 8790
```

Then build the app with `EXPO_PUBLIC_UNICIRCLE_CHAT_URL=http://localhost:8790`.

## Tests

```sh
npm test            # every suite
npm test account    # one suite: safety, admin, owner, verify, verify-off, account, ai, sync, groups, push, retention, billing, billing-off or billing-nokey
```

Each suite starts its own local server (`wrangler dev`, ports 8791 to 8796) with a fresh, empty
database, runs against it, and stops it. Email codes come back in the response (`DEV_CODES`), so
nothing is emailed. The suites cover sign-up and university email codes, same-university rules,
friends and messages, blocking, reports and automatic suspension, the admin and owner logins, the
App Review demo login, signing in on a new phone, Download my data, crash reports and deleting an
account. The `ai` suite uses a stand-in AI (`AI_PROVIDER=fake`), because `wrangler dev` can't reach
Workers AI without logging in: it checks who may use AI, monthly allowances, refunds when AI fails,
Plus-only tools and transcription minutes.

## Deploy

```sh
CLOUDFLARE_API_TOKEN=... npx wrangler deploy
```

The token needs the "Edit Cloudflare Workers" permissions. The first deploy creates the Durable
Object (the `v1` migration in `wrangler.toml`). The server is then at
`https://unicircle-chat.<your-subdomain>.workers.dev`.

## Settings (secrets)

Set these in the Cloudflare dashboard (the worker's Settings, Variables and Secrets) or with
`npx wrangler secret put NAME`. None of them go in the code.

- `BREVO_KEY` or `RESEND_KEY`: switches on 6-digit email codes. Students then prove their
  university with their university email, and only meet students at the same university.
- `EMAIL_FROM` (optional): the sender, such as `UniCircle <codes@your-domain>`. With Brevo it
  defaults to the account's confirmed sender.
- `OWNER_EMAILS` (optional): the app owner's own email addresses, separated by commas. An account
  that confirms one of these with a code is the admin. The admin can find and add students at every
  university, sees every flatmate listing, and gets a "Welcome admin" email. Students at other
  universities still don't find the admin in search, but can reply to them. Take an address out to
  end its admin access.
- `REVIEW_EMAIL` and `REVIEW_CODE` (optional): a login for Apple's App Review team. Typing that
  email in the app and then that 6-digit code (no email is sent) puts the reviewer in a sandbox
  with two demo students who answer automatically, apart from every real student. Change the code
  after a review if you like.

Safety (what Apple asks of apps where people chat): names, courses and flatmate listings can't
contain swearing, sexual words or slurs, and slurs are starred out of messages (`src/moderation.js`,
word sorting shared with the app in `../src/lib/moderation-words.json`). Anyone can be blocked.
Reports are saved and emailed to `OWNER_EMAILS`; three different people reporting someone within a
week suspends them until the admin looks. The admin can suspend or lift a suspension from any
profile in the app.

## UniCircle AI

`POST /api/ai/<task>` runs one study task for a signed-in student; `POST /api/ai/transcribe?seconds=N`
takes a recording (up to 25 MB) and streams back the transcript with timestamps. `GET /api/plan`
returns the student's plan, this month's usage and when it resets.

- **Who:** only accounts that confirmed a university email (one email, one allowance), and not
  suspended ones.
- **Allowances:** counted on the server per calendar month (UTC), in `src/plans.js`. Free: 30
  transcription minutes, 5 summaries, 5 flashcard sets, 5 quizzes or mock exams, 20 assistant
  requests. Plus: 300, 30, 100, 50 and 150. AI revision plans and revision packs are Plus only. The
  admin gets Plus. Nothing is unlimited.
- **Fair use:** at most 10 AI requests a minute and 300 a day per student, and 20,000 a day in all.
- **Failures cost nothing:** a request is counted before the AI runs (so two at once can't both
  squeeze in) and given back if it fails. Transcription is charged by the recording's real length.
- **Provider:** `src/ai.js`. Cloudflare Workers AI (the `AI` binding in `wrangler.toml`) is used by
  default. To switch to OpenAI later, set the secret `OPENAI_API_KEY` and the variable
  `AI_PROVIDER=openai` (optionally `OPENAI_MODEL`, `OPENAI_TRANSCRIBE_MODEL`); the tasks, schemas
  and allowances stay the same.
- **Workers AI on the free Cloudflare plan** includes a small daily allowance. When it runs out,
  requests fail with "UniCircle AI is busy" (and cost the student nothing) until the next day. For
  real students, move to the Workers Paid plan.
- **Checking after a deploy:** with the secret `DIAG_KEY` (32+ characters) set, `POST
  /api/diag/ai?task=summarise` with the header `X-Diag-Key` runs a task without an account. Delete
  the secret when you're done; without it the route doesn't exist.

## UniCircle Plus (Stripe)

Free is the default plan and needs no payment. Plus is a Stripe subscription: the "UniCircle Plus"
product with two prices found by lookup key, `unicircle_plus_monthly` (£4.99 a month) and
`unicircle_plus_annual` (£39.99 a year). The code is in `src/billing.js`; the `billing` test suites
use a stand-in Stripe (`test/stripe-mock.mjs`).

- **Who has Plus is decided here,** from Stripe's records: a subscription that's active, trialing
  or past due (Stripe still retrying the card), until 2 days after its paid period ends. The app's
  own idea of the plan is never trusted.
- **Buying** is on Stripe Checkout, from the web app only. (Apps sold in the App Store must use
  Apple's in-app purchase for this, so the iPhone app doesn't sell Plus yet; Restore purchases there
  finds a subscription bought on the web.) It needs a confirmed university email.
- **Webhooks** (`POST /api/billing/webhook`) are checked against `STRIPE_WEBHOOK_SECRET`, then the
  subscription is read again from Stripe. The Stripe account is shared with other projects, so only
  subscriptions marked `app=unicircle` count; other events are acknowledged and ignored.
- **Cancel** stops renewal and keeps Plus to the end of the paid period; **resume** undoes it.
  Deleting an account cancels its subscription at Stripe first.
- **Settings:** `STRIPE_SECRET_KEY` (secret), `STRIPE_WEBHOOK_SECRET` (secret), and optionally
  `APP_ORIGINS` (comma-separated web addresses Checkout may return to; the Render site and localhost
  by default). A live key (`sk_live_`) is refused unless `PAYMENTS_LIVE` is `1`, so test mode can't
  turn into real charges by accident.
- The Stripe account has Managed Payments on, which needs a tax code on the product (set to
  software as a service, personal use) and doesn't allow custom Checkout text.

## Groups

`src/groups.js`: chats for more than two people, always inside one university (tables `grp` and
`grp_member`; messages share the `messages` table as conversation `g:<group id>`).

- **University community** and **course group** (course and year, degree letters ignored): joined
  automatically once the university email is confirmed; leaving is remembered, and they can be
  joined again. A new course or university moves you.
- **Society**: made by a student (3 a day, 10 groups run at most), found and joined by anyone at the
  same university, names unique per university. **Private study group**: joined only with its
  8-letter code (10 tries an hour), at most 30 people; whoever runs it can make a new code.
- No member counts, followers or likes anywhere; lists are A–Z. Who is in a society isn't shown.
- Safety: the word filter on names and descriptions, slurs starred out of messages, blocks hide
  messages both ways, reports carry the message and the group, whoever runs a group (and the admin)
  can delete messages and remove people (who can't come back), 20 messages a minute.
- Routes: `GET/POST /api/groups`, `POST /api/groups/join` (code), and under `/api/groups/:id`:
  `GET`, `PUT`, `DELETE`, `join`, `leave`, `read`, `mute`, `code`, `remove`, `report`,
  `messages` (`POST`, and `DELETE messages/:mid`). Live events: `groups`, `group-message`,
  `group-unsend`, `group-gone`, `group-members`.
- Download my data lists your groups and your group messages; deleting an account deletes its
  group messages and hands groups it ran to the longest member (or deletes them if empty).

## Notifications

`src/push.js`: web push for the web app (standard VAPID and RFC 8291 encryption, so the push service
can't read a notification) and Expo push for the iPhone and Android apps. The server makes its own
push key the first time it's needed and keeps it with the rest of the data, so there's nothing to
set up. A notification is queued only for someone who isn't looking at the app (the app tells the
server when it goes to the background) and only for what they've switched on, never for muted
groups or blocked people; the Hub's alarm sends the queue, at most 40 requests at a time (the free
plan allows 50 per run). Devices that have gone are forgotten. The web app's deadline reminders, and
the end of a focus round or break (sent only if the app isn't open, and switched off with the
`focus` setting), are kept until each is sent; the phone apps set their own reminders on the phone. The server only posts
to the real push services (Apple, Google, Mozilla, Microsoft, Expo). The `push` suite checks all of
this against a stand-in push service, including decrypting each notification as the device would.

## Clean-up (how long data is kept)

`src/retention.js` runs at most every 6 hours while the server is in use, so data is kept no longer
than the privacy policy says: accounts not opened for 2 years are deleted (not ones paying for Plus,
the admin or App Review's demo accounts), reports after a year, crash reports after 90 days, AI
usage counts after 13 months, suspension records after 2 years, and IP address limits once they
expire. "Last opened" is written at most every 12 hours. The periods can be shortened for tests
(`INACTIVE_DAYS`, `REPORT_DAYS`, `ERROR_DAYS`, `BAN_DAYS`, `PURGE_EVERY_MS`); the `retention` suite
does that.

## Backup and sync

`POST /api/sync/push` and `POST /api/sync/pull` (`src/sync.js`) keep a copy of each student's
study data: modules, timetable, assignments, lectures (transcripts and summaries, not the audio),
flashcards, quizzes, exams, reminders, focus sessions, mock exam results and the study streak.
Money, photos and recordings stay on the phone.

- Each item is stored on its own with the time a phone saw it change; the latest change wins, and
  deleted items are kept as markers so other phones delete them too. Every change gets a number
  (`rev`), so a phone asks only for what changed since it last looked, in parts of about 700 KB.
- The app (`src/lib/sync.ts`) works out what changed by comparing each item with a fingerprint of
  how it was when last synced, so no screen has to remember to mark changes. A phone new to an
  account fetches the backup first, which is how signing in on a new phone brings everything back.
- Limits: a confirmed university email, 400 KB an item, 25 MB a student. All of it is in Download
  my data and deleted with the account.
