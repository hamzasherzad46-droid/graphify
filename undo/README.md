# UNDO — Meet Differently

UNDO is an adults-only (18+) social discovery platform: dating, friendship, and later live
introductions, mutual connections, an AI companion and real-world plans. This directory holds the
product plan, the brand, and the Phase 1 foundation in working code.

## What is in here

| Path | What it is |
| --- | --- |
| [`docs/`](docs) | The planning pack: product analysis, dependencies, legal and regulatory risks, infrastructure costs, partnerships, technology stack, system architecture, database schema, user journeys, roadmap and pricing research |
| [`brand/`](brand) | Logo, symbol, app icon artwork, palette and type system |
| [`packages/shared`](packages/shared) | Validation schemas, API types, realtime event types, design tokens and reference data shared by the server and the app |
| [`apps/api`](apps/api) | The Phase 1 backend (Node.js, Fastify, PostgreSQL, Redis) with integration tests |
| [`apps/mobile`](apps/mobile) | The Phase 1 app for iOS, Android and the web (Expo, React Native, Expo Router) |
| [`render.yaml`](render.yaml) | A private, password-protected test copy on Render's free plan, for trying the app on a phone (see "Try it on your phone") |

Read the planning pack in order, starting with [docs/01-product-analysis.md](docs/01-product-analysis.md).
Items marked **Decision needed** in the docs are choices for the founders, not engineering defaults.

## What is real today

Phase 1 of the backend is implemented and tested end to end against PostgreSQL and Redis:

- **Accounts**: email and password registration (Argon2id), 6-digit email verification codes,
  sign-in, sign-out, sign-out everywhere, password reset. People under 18 are refused at
  registration and the database rejects any date of birth under 18.
- **Age check gate**: no member feature works until the age check is passed. The check is a photo
  ID matched to a live selfie with Stripe Identity (see below), or a development stand-in on test
  copies without a Stripe key.
- **Profiles**: name, bio (no links), gender, intent tags (any of Relationship, Casual, Friends),
  up to three prompts from a fixed list with short answers (no links), languages, interests,
  country and town, optional location snapped to a ~1 km grid, visibility toggle, privacy settings
  (distance, read receipts, typing, active status, voice messages Off / On / Voice First).
- **Soundtrack**: Profile → Soundtrack adds up to six songs found with Apple's iTunes Search API.
  The app searches Apple directly (never through UNDO's server, because Apple limits searches per
  address, about 20 a minute), waits until typing pauses, remembers each search for a day, and
  keeps itself to 15 searches a minute. The server stores only Apple's ids, the names and three
  links (cover art, Apple's 30-second preview clip, the Apple Music page) and refuses any link that
  isn't Apple's, so nobody can attach their own audio. On a profile card each song plays 10 seconds
  of Apple's preview (one sound at a time in the whole app) and has a **Listen on Apple Music** link.
  When both people have songs, the card shows a **music match**: each song scores 1 for the same
  song, 0.6 for the same artist and 0.25 for the same genre, each list is averaged against the
  other, and the two averages are averaged (so it reads the same both ways), with the reason in
  words ("You both picked …").
- **Photos**: up to six; decoded and re-encoded so EXIF and GPS data are removed; duplicates and tiny
  images refused; served only through signed, expiring links; manual moderation queue.
- **Discovery**: two modes. *Compatibility* ranks people by shared interests, languages, intent tags,
  distance and recent activity and says why each person is shown. *Random* is genuinely random among
  people who pass both people's filters. Filters apply in both directions (gender, age, distance,
  at least one shared intent tag), and blocks, passes and existing matches are excluded.
- **Matching**: a match needs two likes; simultaneous likes create exactly one match. Unmatching
  removes the conversation for both people.
- **Messaging**: real-time over WebSocket; reactions, read receipts and typing indicators that are
  shared only when both people allow them; links flagged; retries never duplicate messages.
- **Photos in chat** (Phase 2): once the other person has replied, either can send a photo. It is
  re-encoded like profile photos (metadata removed) and, unless auto-approval is on, waits for a
  moderator before the recipient can open it; the sender alone is told why if it is rejected. The
  recipient sees it blurred until they tap. Files are deleted when the match ends (unmatch, block or
  account deletion); a report keeps a copy as evidence. There is no automated scanning or hash
  matching yet (no vendor), so this relies on human review: see the risk note in the roadmap.
- **Safety**: block, report (12 categories, with priority), evidence copied at report time so it
  survives unmatch and account deletion, staff alerted by email for the most serious categories,
  moderator API for reports and photos, warn, suspend, ban and unban, re-registration blocked for
  banned emails, append-only audit log.
- **Your data**: full JSON export, and immediate account deletion with photo files removed.
- **Discovery Wheel** (Phase 2): a spin puts up to 8 real people on the wheel, shown only by an
  interest each. The server decides where it stops before it turns: weighted by fit in *For you*,
  equally likely in *Random*. Members get 5 free spins a day (a setting), reset at midnight UK time;
  a spin when nobody fits is not counted, and an undecided result is kept until you like or pass.
- **Mutuals** (Phase 2): connections made by swapping personal codes or share links, which the
  other person must accept. Mutuals then shows people connected to your connections but not to you,
  under the usual two-way filters, with how many connections you share and their names. Anyone can
  opt out of being named or used to introduce people. Blocking ends a connection. Finding friends
  from phone contacts is not built: it needs verified phone numbers.
- **More discovery filters** (Phase 2): "only people who share a language" and relationship goals,
  both applied both ways like the other preferences.
- **Private discovery range** (Phase 2, gated): a band from 1 to 10 per person, recalculated every
  15 minutes from the last 90 days of likes and passes, with likes from selective people counting for
  more. Discover and the Wheel show your band and below, a small share of the band above, and everyone
  new for their first two weeks. Nobody has a band until enough people have history (100 by default).
  Never shown as a number; included in the data export. **Off unless `DISCOVERY_RANGE=true`, and
  production refuses it until the fairness review is recorded** ([docs/10-roadmap.md](docs/10-roadmap.md) §10.5).
- **Ethnicity and skin-tone filters** (Phase 2, gated): optional, after explicit, versioned consent.
  The five 2021 Census groups and the ten Monk Skin Tone Scale tones, stored only as keyed blind
  indexes (HMAC-SHA-256). Only people who shared a value outside your preference are hidden, both
  ways; people who shared nothing are always shown. Never used for ranking or the range. Withdrawing
  deletes everything at once and works even when the feature is off. An admin-only fairness audit
  shows band spread by gender and consented ethnic group, for groups of 50 or more only. **Off
  unless `SENSITIVE_FILTERS=true`, and production refuses it without a dedicated key and the
  recorded legal review and DPIA update.**
- **Capabilities**: `GET /v1/capabilities` tells the app which features this deployment really
  supports, so it never shows a button for something that does not work.

The app ([`apps/mobile`](apps/mobile)) uses every one of those endpoints:

- **Onboarding**: sign up with date of birth (under-18s refused), email code, age check, profile,
  photos, discovery preferences and optional location, in that order. The app resumes at the next
  unfinished step, and the member screens stay locked until every step is done.
- **Wheel**: the Discovery Wheel with a physics spin that eases to the server's result (worked out
  frame by frame, so the speed never jumps; about 2.5 seconds from tap to result), a tick and a
  haptic as each slice passes, a soft chime on the reveal (sounds can be muted, and the choice is
  remembered), a reduced-motion mode with no spinning, and a "How the wheel works" sheet. Tap Spin
  or flick the wheel itself, either way round; a slow drag just turns it and lets it go back
  without using a spin. How hard you flick doesn't change who it stops on: the server decides.
- **Mutuals**: a deck of friends of friends with the shared connections named, a Connections screen
  (your code, share, new code, add a code, requests with a live badge, remove), share links that open
  a "send a request" screen, and a privacy switch.
- **Discover**: *For you* and *Random* modes, a "How discovery works" sheet with the server's own
  explanation, the reasons each person is shown, pass and like, and an "It's mutual" moment.
- **How discovery works**: a full plain-English page (Profile → How discovery works) covering filters,
  ordering, the discovery range and the ethnicity filters, matching what this deployment really does.
- **Ethnicity and skin tone**: the consent screen, then "about you" and "who you'd like to see"
  with Monk-scale swatches, and withdraw-and-delete (Preferences, or Privacy → Sensitive details).
- **Chats**: new matches, conversations with unread counts, real-time messages, typing, read
  receipts, reactions, link warnings, failed-send retry, and a menu to view the profile, unmatch,
  block or report. The photo button sends a photo; photos from the other person arrive blurred
  with "Tap to view", and open full screen with a Report button. With the message box empty, the
  microphone button records a voice message (tap to start, then send or delete; up to a minute),
  which plays with a waveform. Like photos, it can only be sent once the other person has written,
  and anyone can turn voice messages off in Privacy. **Voice First** (Privacy → Voice messages →
  Voice First) turns that round for the person who chooses it: a new match can *only* send them a
  voice note of 5 to 60 seconds until they reply, and text, photos and plans unlock for the match
  the moment they do. Their card says "Voice First: say hi with a voice note", and the chat shows a
  voice-note button instead of the text box, with the reason. Off, On and Voice First are one
  setting, so they can't contradict each other. The server rewrites every recording as plain
  16 kHz mono WAV from its samples alone, so nothing else in the upload is kept, and serves it
  with byte ranges for Safari. Voice messages are delivered straight away like text (not held for
  review); a report keeps a copy for the moderator, and they're deleted when the match ends.
  There are no transcripts yet. When they're added, they'll use the phone's own speech
  recognition (no paid service, nothing sent to another company by UNDO).
- **Plans (Planner Lite)**: in a chat, the menu → **Plan something** starts a plan with that
  match. Either of you suggests ideas (what, optionally where, and a day and time; links aren't
  allowed) and votes yes or no; once you've both said yes to one, either of you can confirm it.
  The plan sits at the top of the chat for both of you and updates live. A confirmed plan has
  **Add to calendar** (a calendar file), **Open in Maps** (a search for the place you wrote),
  **Share with a friend** (who, what, when and where, for safety), **Change plans** and **Cancel**.
  **Profile → Your plans** lists them. Nothing is booked or paid for, and the place isn't checked.
  Plans end with the match, are kept with the messages in a report, and are in the data export.
  With notifications on, both of you get a reminder 2 hours before a confirmed plan.
- **Profile Coach** (Profile → Profile Coach; on when `ANTHROPIC_API_KEY` is set): you describe
  yourself (20 to 1,000 characters), and Claude, Anthropic's AI, called from UNDO's server only,
  reviews each photo honestly (a score out of 10 for how well it works on a dating profile, never a
  score of you; what works; what to try; labels such as Lighting, Sunglasses or hat, Group shot,
  Might not show you), suggests the best order with the reason, writes three bios in your own voice
  from your own facts and helps with prompt answers. **Use this order**, **Use this bio** and
  **Use this answer** apply them (bios and prompts ask first); nothing changes otherwise. What's
  sent: your photos (shrunk to 1024 px, metadata removed), what you wrote, and your bio, prompt
  answers, interests, languages, intent tags and songs; never your name, age, gender or location.
  Five reviews a day. The latest review is kept for you alone (in the data export, deletable, gone
  with the account). The server checks every answer the AI gives (each photo scored once, no
  links, prompts only from the list) and tries once more if it doesn't fit.
- **Spark** (in every chat; on when `ANTHROPIC_API_KEY` is set): a bar at the top of the chat with
  a chemistry bar. Opening it asks you both the same question, written by Claude from your two
  public profiles (Spark never reads the chat): light "this or that" questions first, then open
  ones that go deeper. Each of you answers privately; both answers show to both, live, once you've
  both answered, and the bar moves on. After six, Spark suggests a first-date idea that suits you
  both (public, low-cost, easy to leave, never a named business), with **Another idea**. Up to 12
  questions per match. It is paused while Voice First applies (until the first reply) and when the
  other person's account is suspended. The other person gets a notification for a new question,
  your answer, the reveal and the date idea (under Messages). Revealed answers are kept in a
  report's evidence; everything goes with the match and is in the data export.
- **Matchmaker** (Matches → Intros, or Connections → Introduce two friends): pick two of your
  Connections and write why they'd click (up to 300 characters, no links). Each gets the intro
  with the other's card and says yes or no privately. Both yes is a match. A no is never shown to
  anyone: the friend and the other person keep seeing
  "waiting" until the intro runs out (7 days), and for 90 days nobody can put that person forward
  to the same person again (a new intro is quietly answered no for them). Anyone can turn off
  **Friends can introduce me** (Profile → Privacy); the friend is told only "You can't introduce
  these two right now", whatever the reason (setting off, a block, already matched). Optionally
  set it up as a **blind date** (both must be verified): a day and time 3 hours to 14 days ahead,
  a vibe and an area, with no photos and a public place suggested, as below. 10 intros a day.
- **Blind Date** (IRL → Blind date; verified members only): choose a time window, an area (near
  you or found by name) and a vibe (coffee, drinks, food, museum or gallery, a walk). You're
  matched with someone waiting who fits (same vibe, at least an hour in common, areas within
  10 km, both people's usual filters, and never one of your Connections), with no photos on either
  side: their card and the chat show a placeholder, and photos can't be sent in the chat.
  The app suggests a named public place near the middle (from OpenStreetMap; a suggestion, not a
  booking). From an hour after the start, each can tap **Reveal my photos**; photos show only once
  both have. At most 3 coming up.
- **Right Now** (its own tab; verified members only): say you're free for 1 to 4 hours for coffee,
  food, drinks, a walk or casual (casual only if Casual is one of your intent tags), from your
  profile location or where you are now. You see people within 10 km free for the same thing (who
  pass both people's filters) and can ask to meet. Both must say yes; a no is never shown. A yes is
  a match with a public place suggested between you. It ends by itself (or tap Stop). 10 asks an
  hour.
- **Safety for meeting** (Profile → Trusted contact, then the banner in a Blind Date or Right Now
  chat): add someone you trust (name and email). **Share with them** emails who you're meeting
  (first name and age), what, when and where, with a private safety link that shows the latest
  and needs no account, plus the time you'll check in by. **I'm OK** tells them you're fine;
  **Give me 30 more minutes** moves it on; **Check on me** emails them straight away to call or
  message you; if you don't check in on time, they're emailed once. **Stop sharing** emails them
  and hides the details from the link; the link expires a day after the check-in time. The email
  and page give the emergency number.
  Real emails need a mail provider (SMTP); on the test copy they go to the test inbox.
- **IRL events** (IRL → Events; needs `TICKETMASTER_API_KEY`): concerts, raves, club nights and
  parties within 25 km, or 80 km with **Nearby cities too**, for the next 30 days, from
  Ticketmaster's Discovery API. **I'm going** is private unless you also turn on **Show me to
  others going** (off by default); people who show themselves see each other and can like from
  there. Tickets open on Ticketmaster; UNDO sells nothing. Skiddle is not connected (see
  docs/05).
- **IRL plans** (IRL → Plans): anyone can host a plan or party with a title, a time (up to 60 days
  ahead), an area, a private exact address, a cap (2 to 30), a vibe and who it's for (friends,
  dating or both). People within 50 km who fit the audience ask to join, with a note; the host
  approves or declines (a decline is just "not this time"). Approved people see the address and
  join a group chat that's made automatically and stays open until 72 hours after the start. The
  host can remove people or cancel; anyone can leave or report the host. 3 new plans a day, 10 a
  week, at most 5 coming up.
- **Notifications** (web app): **Profile → Notifications** turns them on for the device you're on and
  sends a test. They cover new messages, matches (sent to the person who liked first; the other
  sees the match on screen) and plans (started, a new idea, confirmed, changed or cancelled), plus
  the plan reminder. Each kind can be switched off. They're discreet by default ("You have a new
  message"); **Show names and messages** adds who and what. Nothing is sent while UNDO is open on
  one of your screens, except plan reminders, and signing out of a device turns its notifications
  off. They work in Chrome (including on Android), Edge, Firefox and Safari on a Mac, and on iPhone
  and iPad (iOS 16.4 or later) once UNDO is added to the Home Screen from Safari's Share menu. The
  iPhone and Android apps will need their store versions for notifications. The server only sends
  to the browsers' own push services (Google, Mozilla, Apple, Microsoft), encrypted so that they
  can't read what's inside.
- **AI Best Friend** (built and tested, but **switched off**: it isn't connected to an AI model
  yet, so the app doesn't show it). When it is on, it sits at the top of **Chats**. The first
  time, it says plainly that it's an AI, not a person, that what you write goes to Anthropic (the
  AI provider) to write each reply, and that it isn't a therapist or an emergency service; you
  tick that you understand, then pick its name, personality (playful, balanced, calm or direct),
  humour (0 to 5) and whether it remembers things about you. Replies stream in live. Quick
  starters fill the box (help me reply, date ideas, I need to vent, confidence boost). If a
  message suggests suicide, self-harm or danger (a word list, plus a second check by the AI for
  what words miss), the reply follows a crisis protocol and support services for your country
  appear under it with call and text buttons (UK: 999, Samaritans 116 123, Shout 85258, NHS 111;
  also US, Canada, Ireland, Australia and New Zealand; elsewhere your emergency number and Find a
  Helpline). After three hours in one sitting it suggests a break. There's a daily message limit
  (40 by default, reset at midnight UK time), a menu with support services, **Clear chat**,
  settings, **Start over**, and **What it remembers** (see, add, change and delete; up to 40
  things; turning memory off forgets them all; it's told never to note health, money or contact
  details). Chats and memories are encrypted with a key for each person, never shown to staff, in
  the data export, and deleted with the account. It checked out with a scripted stand-in in
  place of the AI; it has never talked to a real model yet.
- **Premium: UNDO+ and UNDUX** (built; on the test copy it is connected to Stripe in **test mode**, so no real money moves, and it is **not on sale** until Stripe's live mode is switched on; see below): Profile →
  UNDO+ and UNDUX lists only what each really changes here. UNDO+: more Discovery Wheel spins a
  day (15 instead of 5 by default) and, while the private discovery range is switched on, a range
  that reaches two bands above your own. UNDUX: **see who likes you** (everyone sees how many
  people like them; UNDUX shows who, newest first, to like back for a match straight away or pass),
  **undo a pass** from the last 24 hours (newest first; the person comes back to Discover and is
  never told), no daily limit on spins (everyone is held to 60 spins an hour, to stop automated
  use) and, while the range is on, every band. Nothing else is paid: the other limits (messages,
  likes, uploads and so on) are anti-spam limits that are the same for everyone, and safety and
  privacy features are never behind a payment. It says plainly that neither buys matches, likes or a
  higher place, that both renew until cancelled and how to cancel, and that safety stays free.
  Plans and prices come from Stripe exactly as Stripe will charge them; which tier a price buys
  comes from the `undo_tier` label on its Stripe product. You pay on Stripe's own page (UNDO never
  sees the card); on return it is confirmed with Stripe straight away. **Manage subscription**
  opens Stripe's billing page (switch between UNDO+ and UNDUX, change plan length, card,
  receipts, cancel). Deleting the account cancels the subscription first; banning an account
  cancels it too. Admins can give UNDO+ or UNDUX for a while from the console (with a reason,
  recorded in the audit log), which is how it can be tried on the test copy without payments.
  Buying works on the web; the iPhone and Android apps will need Apple's and Google's own
  purchases. On the test copy it has been checked against Stripe itself in test mode: the plans
  load from Stripe, Continue opens a real Stripe checkout, Manage subscription opens Stripe's
  billing page, and Stripe's notifications turn it on and off. The Stripe payment page was not
  filled in by the checks (it couldn't be opened from the machine that ran them); try it with
  Stripe's test card 4242 4242 4242 4242.
- **Safety**: Report and Block under every profile card (Discover, Wheel, Mutuals, Likes) and in
  every chat's menu (with Unmatch); reporting has block on by default; a blocked list with unblock,
  a safety page with UK emergency numbers, and privacy controls.
- **Layout and look**: five tabs, Discover, Matches, IRL, Right Now and Profile (IRL and Right Now
  hide themselves if a copy switches them off). Discover has a switch at the top
  for People, Wheel and Mutuals (older /wheel and /mutuals links still work). Dark by default, with
  an Appearance setting on the Profile tab: Dark, Light or Match phone.
- **Account**: edit profile, photos and preferences, download your data, sign out everywhere, and
  delete the account (password confirmed).
- **Staff console** (Profile → Moderation; a sidebar on a computer, a row of sections on a phone): staff
  must set up two-step sign-in with an authenticator app (time-based codes, with 10 single-use
  recovery codes) before any staff tool loads, and enter a fresh code on each new session and every
  12 hours. Codes can't be reused, and production refuses to start with this switched off. Inside:
  an overview of what is waiting, the report queue (sorted by priority) with the copied evidence
  (including copies of chat photos), member search with each account's reports and history, warn,
  suspend and ban with a reason (from a report or directly), appeals (restore), and review queues for
  profile photos and chat photos. Admins also manage staff (give access, change role, remove, reset
  a lost authenticator) and read the audit log. Staff accounts can't be actioned until an admin
  removes their access, and nobody can change their own. Searches and account views are recorded in
  the audit log. Messages are never shown, only the evidence copied into a report.

The web build has been run end to end in a headless browser against a local API and database: sign-up
to a match and a real-time chat between two signed-in accounts (typing, read receipts, reactions,
link warning) in light and dark mode, then privacy settings, a second photo held for review, report
and block, unblock, a moderator's warning and photo approval, data export, a wrong-password
deletion attempt and account deletion. A second pass of 22 checks covered the edge cases:
under-18 refusal, wrong codes, password reset, signing out mid-onboarding, both discovery modes and
the empty state, profile, photo and location edits, unmatching (seen live by the other person),
hiding from discovery, suspension and restore, a ban that signs the member out live, unknown
addresses, desktop width and accessible button names. The browser console showed no errors apart
from the refusals those checks provoke on purpose. The iOS and Android builds have not been run yet: they
need Xcode or Android Studio (or EAS) on a machine that has them.

### Development stand-ins (the server refuses to start in production with any of them)

| Stand-in | Why | What production needs |
| --- | --- | --- |
| Development age check (self-declaration plus the registered date of birth) | Lets the copy run with no provider key | Stripe Identity with a live restricted key (built; see "Age check with Stripe Identity"), plus a legal sign-off that it meets Ofcom's bar |
| Console mail (printed to the server log, and readable by each member in the app's test inbox) | No mail provider configured | SMTP or an email API (credentials) |
| Local disk or database photo storage (`MEDIA_STORAGE=local` or `database`) | No cloud account configured | S3-compatible storage and a CDN (credentials) |
| Photo auto-approval (optional) | Lets one developer test without a moderator | Human moderation and an image-moderation vendor |
| Demo accounts that like you back and say hello (`DEMO_ACCOUNTS_LIKE_BACK`, optional) | Lets one person try matching, chat and photos on a test copy | Off: only real people, and only real likes |
| In-process realtime and rate limits when `REDIS_URL` is unset | Single-machine development | Redis (already supported; set `REDIS_URL`) |

### Not built yet

Phone and Sign in with Apple/Google, notifications in the iPhone and Android apps (web notifications are built), voice message transcripts, automated image scanning and hash matching, Stranger Chat, contact discovery for Mutuals, AI Best
Friend's connection to the AI model (everything else in it is built), Premium purchases in the iPhone and Android apps (web purchases through Stripe are built), venue listings and bookings (Planner Lite and IRL plans are built: plans only, nothing booked), Skiddle event listings (its API terms are non-commercial without Skiddle's written approval), the business dashboard and sponsored placements, and
company single sign-on for staff (it needs an identity provider such as Google Workspace or
Microsoft Entra; staff use their UNDO account plus an authenticator app for now). These are planned in [docs/10-roadmap.md](docs/10-roadmap.md); several need
commercial agreements listed in [docs/05-partnerships.md](docs/05-partnerships.md). The capabilities
endpoint reports all of them as `false` (its `planner` flag is `true`, for Planner Lite, and
`push.web` is `true`, with the key browsers subscribe with). `aiBestFriend` turns `true` only once
its model connection is in and `COMPANION=true` is set. `spark` and `profileCoach` turn `true` when
`ANTHROPIC_API_KEY` is set (see below). `premium` turns `true` once Stripe is set
up:

1. In Stripe, create two products, "UNDO+" and "UNDUX", with the recurring prices you choose. Give
   each product the metadata `undo_tier` = `plus` or `undux` (a product without it is UNDO+; one
   with any other value is never sold).
2. Add a webhook endpoint at `<your address>/v1/webhooks/stripe` for `checkout.session.completed`,
   `customer.subscription.created`, `customer.subscription.updated` and
   `customer.subscription.deleted`, and copy its signing secret (`whsec_...`).
3. Save the customer portal settings (Settings → Billing → Customer portal) with cancellation on,
   plan switching on for both products with quantity changes off, charges for moving up made
   straight away (prorated) and moves down scheduled for the end of the period, and choose what
   happens when renewal payments keep failing (cancel, or mark unpaid).
4. Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_PRICES` (up to 6 price ids, comma
   separated, from both products) on the server. Production refuses a test key.

### Spark and Profile Coach (Claude)

Both call Anthropic's Claude API from the server with the official package (`@anthropic-ai/sdk`);
the app never talks to Anthropic. Set `ANTHROPIC_API_KEY` on the server (in Render: the service →
Environment). Optional: `SPARK=false` or `PROFILE_COACH=false` turns one off; `SPARK_MODEL` and
`COACH_MODEL` choose the model (the defaults are in `apps/api/src/config.ts`). Without the key both stay off
and the app hides them. The server logs the model and the tokens used for every call (no member
text). Limits: 5 coach reviews a day per person; 12 Spark questions per match, at most 12 a day,
and 5 date ideas a day per match. Answers that can't be used (wrong shape, links, a photo
missed) are retried once, then reported as "didn't work"; refusals are reported as such.
Setting the key does not switch on AI Best Friend (that also needs `COMPANION=true`).

### Places and events for meeting in person (OpenStreetMap, Ticketmaster)

All three are called from UNDO's server only; the app never talks to them, and the server can be
pointed at another provider by changing a setting, with no app update.

- **Area search** (finding an area by name for Blind Date, blind intros and IRL plans) uses
  OpenStreetMap's **Nominatim** service (`NOMINATIM_URL`, on by default; `PLACE_SEARCH=false`
  turns it off). **Please read the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/)
  before relying on it.** It is a free service on donated servers with very limited capacity. It
  allows an absolute maximum of 1 request per second, needs each request to name the application,
  needs results cached, forbids autocomplete-as-you-type and discourages bulk or periodic lookups,
  may block clients that repeat the same query, and says the policy can change and access be
  withdrawn without notice (with a specific warning for commercial apps serving paying customers). How UNDO keeps to it:
  one request at a time with at least 1.1 seconds between them (per server), the name
  `UNDO/0.1 (+your address)`, answers cached for 30 days and shared between members, a search
  only when someone taps Search (never as they type), 30 searches an hour per member, and the
  credit "© OpenStreetMap contributors" wherever results show. With more than one server, or real
  traffic, it must move to a paid geocoding provider or UNDO's own Nominatim before launch.
- **Venue suggestions** (a named public place for a Blind Date or Right Now meet) use public
  **Overpass API** servers that read OpenStreetMap data (`OVERPASS_URL`: a comma-separated list
  tried in order until one answers, by default the main overpass-api.de instance and then the
  private.coffee one; `VENUE_SUGGESTIONS=false` turns it off). They are free and community-run
  with fair-use expectations (the main instance asks for at most about 10,000 requests and 1 GB a
  day per user, and serves heavy users last when busy); UNDO asks once per meet-up and caches
  answers for 7 days. If no Overpass server answers, it asks Nominatim for a few places of the same
  kind in a small area around the meeting point (its documented "[cafe]"-style search, under the
  same one-request-a-second spacing and caching), and if that fails too it tries again each minute,
  up to 5 times, then tells both people to pick a busy public place themselves. Each time the
  fallback answers, the server logs a warning, "venue search used its backup service", with why
  Overpass failed. On the test copy (Render), overpass-api.de refused connections and
  private.coffee answered with a page that isn't map data, so suggestions there come from the
  Nominatim fallback. For launch, run UNDO's own Overpass server or use a paid places provider.
- **Event listings** use the **Ticketmaster Discovery API** (`TICKETMASTER_API_KEY`: the Consumer
  Key of an app made at developer.ticketmaster.com; IRL → Events is hidden without it). The free
  key allows 5,000 calls a day and 5 a second; UNDO caches each area's results for 15 minutes.
  **Before launch:** Ticketmaster's API terms forbid deriving revenue from the API "for direct
  commercial or monetary gain or otherwise" (UNDO sells subscriptions), and require removing
  content within 24 hours on request and a privacy notice covering it, so get Ticketmaster's
  written agreement (for example through its partner or affiliate programme) and a legal view
  first. **Skiddle is not connected**: its API is for non-commercial use unless Skiddle approves
  commercial use in writing, and its event data format could not be checked from here.

Data: venues and areas are © OpenStreetMap contributors, under the Open Database Licence
(ODbL); the app shows the credit with a link to openstreetmap.org/copyright.

### Age check with Stripe Identity

The age check can be a photo ID matched to a live selfie, on Stripe's own page (Stripe Identity:
passport, driving licence or national ID card; the ID must be photographed live and the selfie must
match it). UNDO receives the result and the date of birth on the ID, never the photos. If the ID
shows the person is under 18, the account is closed, the email can't be used again, and the app
says why. To switch it on:

1. In Stripe (test mode first), create a **restricted key** with write access to Identity
   verification sessions and permission to **read sensitive verification results** (Stripe only
   returns the date of birth to such a key).
2. Set `STRIPE_IDENTITY_KEY` to it and `AGE_ASSURANCE_PROVIDER=stripe_identity` on the server. With
   a test key the app says plainly that no real ID is checked; production refuses a test key.
3. Add the `identity.verification_session.*` events (verified, requires_input, processing,
   canceled) to the webhook endpoint above. The app also asks Stripe directly when someone comes
   back from Stripe's page, so a late notification only makes it slower, never wrong.

Photo-ID matching is one of the methods Ofcom lists as capable of being highly effective age
assurance; whether UNDO's set-up meets that bar still needs a legal sign-off before launch. Each
check costs money: Stripe's US page says $1.50 per verification; the UK price was not confirmed.

Checkout always turns off Stripe's Managed Payments (Stripe selling on your behalf, for an extra
fee), which Stripe switches on by default for new accounts. UNDO is the seller, so tax on sales
(such as VAT) is UNDO's to handle.

## Try it on your phone

[`render.yaml`](render.yaml) sets up a private test copy on Render's free plan. It is one web service
that runs the API and serves the web app, plus a free Postgres database. You open it in your phone's
browser. Setting it up:

1. Sign in at render.com with GitHub. Render says the free plan needs no payment card.
2. Choose **New → Blueprint** and connect this repository. Pick the branch to run, and set
   **Blueprint Path** to `undo/render.yaml`.
3. When asked for `PREVIEW_PASSWORD`, choose a password of at least 8 characters. Every visitor
   needs it, and the service will not start without one.
4. Apply. The first build takes a few minutes. Then open the `undo-test` service's `onrender.com`
   address on your phone and enter the password.

Using it:

- Sign up with any email address. Email is not connected, so on the code screen tap
  **Show my code**.
- The 24 demo accounts are in London. Set your town to **London** (United Kingdom) and skip
  "Use my location" to see them.
- Demo accounts like you back, so a like is an instant match. To reply as that person, open the
  same address in a private tab and sign in with the email in their bio (password
  `demo-password-123`).
- The **Wheel** (Discover → Wheel) has 5 spins a day. A like from the wheel works like any other like.
- To try **Mutuals**, copy the connect code from a demo person's bio, then go to Discover → Mutuals →
  Connections and enter it. Demo accounts accept straight away, and each knows two other demos, who
  then appear in Mutuals.
- The test copy has the **discovery range** and the **ethnicity and skin-tone filters** switched
  on so you can try them (production refuses both until their reviews are done). With so few people
  everyone stays in the middle band, so the range changes nothing yet. Demo accounts haven't shared
  an ethnicity or skin tone, so the filters never hide them: try them with two accounts of your own,
  and use made-up choices.
- **Meeting in person** needs two or three accounts of your own (use a private tab, or another
  browser or phone, for each). On this copy the development age check counts as verified, so
  Blind Date and Right Now are open to every account.
  - **Matchmaker**: account A connects with B and with C (Discover → Mutuals → Connections, swap
    codes), then Connections → **Introduce two friends**, picks B and C and writes a note. B and C
    each see it under Matches → **Intros**; both tapping **Yes, I'm in** makes a match. Try a no
    from one of them: nobody else is ever told.
  - **Blind Date**: in two accounts that aren't connected, IRL → **Blind date** → choose the same
    day, overlapping times (at least an hour in common), the same vibe and nearby areas (search
    for the same area by name, or **Near me** once the account has a location), then **Join the
    blind date pool**. The second
    to join is matched: a chat with no photos and a suggested public place. Tap the banner for
    the details, reveal (from an hour after the start) and safety.
  - **Right Now**: in two accounts near each other (Profile → Discovery preferences → **Use my
    location**, or **Where I am now** on the Right Now tab), pick the same thing and tap **I'm
    available**. One taps **Ask**, the other **Let's meet**.
  - **Trusted contact**: Profile → **Trusted contact**, then **Share with …** in a Blind Date or
    Right Now chat. Email isn't connected here, so use the email address of another of your test
    accounts as the contact and read the message in that account's test inbox (Profile → This
    build → Open test inbox); it has the safety link.
  - **IRL plans**: IRL → Plans → **Host a plan**; another account asks to join, the host approves,
    and the address and group chat appear for them.
  - **IRL events** appear only once `TICKETMASTER_API_KEY` is set on the service (Render → the
    service → Environment).
- To try the staff console, sign in as `moderator@undo.test` or `admin@undo.test` (the admin can
  also manage staff and read the audit log) with the same password, then go to Profile → Moderation.
  The first visit sets up two-step sign-in: you need an authenticator app on your phone (Google
  Authenticator, Microsoft Authenticator or 1Password, for example). Whoever sets it up first holds
  that account's codes, so on a shared test copy agree who does. The admin can reset the
  moderator's two-step in Staff; if the admin loses both the app and the recovery codes, run
  `npm run staff:reset-two-step -w @undo/api -- admin@undo.test` with `DATABASE_URL` set to the
  database's external connection string.

Limits:

- The service sleeps after 15 minutes without visits and takes about a minute to wake.
- Test-inbox emails are lost when it restarts. Ask for a new code if one is missing.
- The free database expires 30 days after it is created.
- Pushes to the branch redeploy automatically only if Render's GitHub app can see the repository.
  Otherwise open the service in Render and choose **Manual Deploy → Deploy latest commit**.

The copy runs every development stand-in listed above, so it is for testers only. It is not for
real members.

## Running it locally

Requirements: Node.js 22+, PostgreSQL 14+, and optionally Redis 7+.

```bash
npm install
cp apps/api/.env.example apps/api/.env      # then set APP_SECRET and DATABASE_URL
createdb undo
npm run api:migrate
npm run api:dev                              # http://localhost:4000
```

Optional demo data (24 clearly labelled demo accounts with abstract artwork, near central London, plus
a hidden demo moderator, `moderator@undo.test`, and a hidden demo admin, `admin@undo.test`; every
demo password is `demo-password-123`):

```bash
npm run seed:dev -w @undo/api
# make half of them like your own account so you can try matching:
npm run seed:dev -w @undo/api -- --like you@example.com
```

### The app

With the API running:

```bash
npm run mobile:web                           # opens the app in a browser at http://localhost:8081
npm run mobile                               # Expo dev server: press i (iOS simulator) or a (Android emulator),
                                             # or scan the QR code with a development build
```

The app finds the API at `http://localhost:4000` on the web and at port 4000 on the same machine as
the Expo dev server on a phone or emulator. Set `EXPO_PUBLIC_API_URL` to point it somewhere else.
An exported web build (`npm run export:web -w @undo/mobile`) can be served by the API itself: set
`WEB_APP_DIR` to its folder (`../mobile/dist` with `npm run api:dev`, which starts in `apps/api`) and
the app then uses the address it was loaded from.
In development, verification codes are printed in the API's log; members can also read their own
emails in the app (code screen: "Show my code"; Profile → This build → "Open test inbox"). On phones the session token is kept
in the Keychain or Keystore (`expo-secure-store`); on the web it is kept in `localStorage`, which is
fine for development but should become an `HttpOnly` cookie before a public web launch.

Give an account moderator access (it must already exist and have a verified email):

```bash
npm run staff:create -w @undo/api -- you@example.com moderator   # or admin
```

After that, an admin can give and remove staff access in the console (Staff). If someone loses the
phone with their authenticator app and their recovery codes, another admin can reset it there, or:

```bash
npm run staff:reset-two-step -w @undo/api -- you@example.com
```

`STAFF_TWO_STEP=false` turns the two-step check off for local development only; the server refuses
to start in production with it off.

### Tests

```bash
npm test                                      # shared package and API
TEST_REDIS_URL=redis://127.0.0.1:6379 npm test -w @undo/api   # also runs the Redis tests
npm run typecheck                             # shared, API and app
```

API tests create and drop their own temporary databases. They connect to
`postgres://postgres@127.0.0.1:5432/postgres` unless `TEST_DATABASE_URL` is set.
