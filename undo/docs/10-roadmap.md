# 10. MVP roadmap, costs and milestones

The brief's five phases are kept, with four adjustments (each marked **Decision needed**):

1. **Stranger Chat gets a go/no-go gate** inside Phase 2 (App Review guidance, staffing, moderation
   vendor and hash-list access must all be in place).
2. **Planner Lite** (outings, voting, shared itinerary, calendar file, "plan only" and partner
   redirects) can move into Phase 2 or 3: it needs no partnerships, costs little, and is the clearest
   expression of "Meet Differently". Full booking and the business dashboard stay in Phase 4.
   **Done**: the "plan only" part is built as M13 in Phase 3 (below). Partner redirects wait for
   partner agreements ([05](05-partnerships.md)).
3. **Discovery bands** ship in Phase 2 only after the fairness review in
   [03-legal-and-regulatory.md](03-legal-and-regulatory.md) §3.6.
4. **Launch one city first** (London), then other UK cities, before any international expansion.

## 10.1 Phase plan

| Phase | Scope | Duration (estimate) | Exit criteria |
| --- | --- | --- | --- |
| **0. Set-up** | Company admin (D-U-N-S, Apple/Google organisation accounts, ICO fee), counsel engaged, DPIA v1, OSA illegal content risk assessment and children's access assessment drafts, age assurance vendor chosen and contracted, brand and design system, CI/CD, infrastructure-as-code | 4–6 weeks (overlaps Phase 1) | Vendor contracts signed; DPIA reviewed by counsel |
| **1. Foundation** | Auth, HEAA age assurance, profiles and photos with moderation, discovery (compatibility + random), likes and matches, real-time messaging, block/report/unmatch, moderation via admin API, data export, account deletion, push notifications | 16–20 weeks | Closed beta: 300–500 verified users in London; crash-free sessions ≥ 99.5%; median report triage < 24 h |
| **2. Signature** | The Wheel, Mutuals and connections, discovery preferences and private discovery range, consented sensitive-attribute filters, moderation console, image messages; **Stranger Chat** if the gate is passed | 14–18 weeks | Public launch in London; D30 retention ≥ 20% (beta benchmark to validate); safety SLAs met |
| **3. Intelligence** | AI Best Friend, advanced recommendations (learned compatibility), Premium (stores + web), voice messages | 10–14 weeks | Premium conversion ≥ 3% of MAU (hypothesis); AI safety red-team passed |
| **4. Commercial** | Planner with Book on UNDO (Stripe Connect), partner redirects, listings import, business dashboard, sponsored placements, booking management and refunds | 16–22 weeks | 50 venue partners live in London; first sponsored campaigns; booking refund SLA met |
| **5. Scale** | More UK cities, then one EU market (needs DSA/GDPR/AI Act work) or Australia (eSafety codes), national partnerships, self-hosted video and moderation, analytics, optimisation | Ongoing | Unit economics positive per city |

## 10.2 Phase 1 milestones (this repository covers M1–M3 in code: the API and the app)

| Milestone | Content | Status |
| --- | --- | --- |
| M1 | Monorepo, shared contracts, database schema and migrations, auth with sessions and email codes, capabilities registry; app sign-up, sign-in and onboarding | **Built** |
| M2 | Profiles, photo upload with re-encoding and moderation queue, discovery (compatibility and random) with explanations, likes, matches; app Discover screen | **Built** |
| M3 | Real-time messaging (WebSocket), reactions, read receipts, typing indicators, block/report/unmatch, moderation admin API, data export, account deletion; app Chats, settings, reporting and staff Moderation screens | **Built** (verified end to end on the web build; iOS and Android builds not yet run) |
| M4 | Age assurance vendor integration (replace development provider), SMS one-time codes, Sign in with Apple/Google, S3 media storage, automated image moderation, push notifications | **Web push built**: messages, matches, plan changes and a reminder 2 hours before a confirmed plan; per-kind switches; discreet unless names and messages are switched on; held back while UNDO is on screen; standard Web Push (RFC 8291 encryption, VAPID signing), sent only to the browsers' push services; works in Chrome, Edge, Firefox and Safari, and on iPhone from the Home Screen (web build verified at phone size with a stand-in push service). Native push needs the store builds (M5) with Apple and Firebase keys. The rest needs credentials and contracts |
| M5 | Store builds (EAS), TestFlight / Play internal testing, closed beta operations | Needs Apple/Google accounts |

## 10.2a Phase 2 milestones

| Milestone | Content | Status |
| --- | --- | --- |
| M6 | Discovery Wheel: server-chosen results (compatibility weighted by fit, random uniform), up to 8 real people per wheel shown by interest only, daily free spins reset at midnight UK time (setting), spins not counted when nobody fits, undecided result kept, physics animation with haptics, synthesised sounds with a remembered mute, reduced-motion mode, explanation sheet | **Built** (web build verified at phone size; native builds not yet run) |
| M7 | Mutuals: connections made inside UNDO with personal codes and share links (request, accept, decline, cancel, remove, new code), friends-of-friends discovery under the usual two-way filters with mutual counts and names, private likes into the normal match flow, "Show me as a mutual connection" privacy switch, blocks end connections, live request badge | **Built** (web build verified at phone size). Contact discovery needs verified phone numbers (SMS provider) |
| M8 | More discovery filters (shared language, relationship goals); private discovery range (selectivity-weighted, Bayesian, 10 bands, exploration window, recalculated every 15 minutes); consented ethnicity and skin-tone filters (versioned consent, blind-index storage, withdraw-and-delete); "How discovery works" page; both in the data export; admin fairness audit (groups of 50+) | **Built, gated**: production refuses `DISCOVERY_RANGE` without `DISCOVERY_RANGE_FAIRNESS_REVIEW`, and `SENSITIVE_FILTERS` without `SENSITIVE_INDEX_KEY` and `SENSITIVE_FILTERS_SIGNOFF` (§10.5). Premium widening waits for Premium. Separate database roles for the sensitive tables are not set up yet |
| M9 | Image messages: sendable once the other person has replied; re-encoded without metadata; human approval queue before delivery (auto-approve only in development); blurred until tapped; rejection reason shown to the sender only; files deleted when the match ends (database-queued, retried every minute); copies kept in report evidence; in the data export | **Built.** No automated scan or hash matching yet: see the risk note below |
| M10 | Moderation console: staff two-step sign-in (authenticator app, recovery codes, 12-hour re-check, no code reuse; production refuses it off), overview of waiting work, report and photo queues, member search with reports and history, direct warn/suspend/ban, admin-only staff management (grant, change role, remove, reset two-step) and audit log browser; staff can't action staff or change their own access; searches and account views audited | **Built** (web build verified at phone and computer sizes). SSO needs an identity provider; the four extra staff roles in [07](07-system-architecture.md) §7.4 wait for a larger team |
| M11 | Stranger Chat | Needs a media relay (for example LiveKit) account, a liveness vendor and the §10.5 gate |

## 10.2b Phase 3 milestones

| Milestone | Content | Status |
| --- | --- | --- |
| M12 | Voice messages: tap to record, up to a minute (stops itself at the limit), delete or send; sendable once the other person has replied; recipients can turn them off in Privacy; the server rewrites each recording as 16 kHz mono 16-bit WAV from its samples alone (no other chunk or metadata kept), refuses unreadable, silent, too short and too long ones, and draws a 48-slice waveform; served with byte ranges; delivered straight away; copied into report evidence; deleted when the match ends; in the data export | **Built** (web build verified at phone size with a test microphone; the iOS and Android recorder is written against expo-audio's WAV stream but not yet run on a device). **Decision needed**: delivered like text, not held for review (see the note below). No transcripts yet |
| M13 | Planner Lite ("plan only"): either person starts one plan per match from the chat menu (one at a time); ideas of what, optionally where, and when (up to five upcoming, in the next six months, no links); yes/no votes, suggesting counts as your yes; either person confirms an idea you both said yes to; the plan shows at the top of the chat for both, live; confirmed plans have a calendar file (signed link for one person, valid one to two hours), an Open in Maps search of the place text, Share with a friend (who, what, when, where) and safety advice; Change plans (back to voting, ideas kept) and Cancel; Your plans list under Profile; a confirmed plan counts as past six hours after it starts; plans end with the match; plans and ideas copied into report evidence with the messages; in the data export | **Built** (web build verified at phone size). Nothing is booked, sold or checked: the place is free text and Maps only searches it. Reminders 2 hours before a confirmed plan go out as web notifications (M4). Group outings, venue listings and booking are Phase 4 |
| M14 | AI Best Friend: pinned in Chats; first-open disclosure (an AI, not a person; what goes to the AI provider; not a therapist or emergency service) with a required confirmation; name, tone, humour and memory settings; replies streamed live over the realtime connection; quick starters; crisis protocol (word list plus a second check by a small model, failing towards yes when it declines) with a serious-mode instruction and country support services (UK, IE, US, CA, AU, NZ, Find a Helpline elsewhere) under flagged replies and in the menu; declined replies replaced with a safe message; break suggestion after three hours in one sitting; daily message limit (setting, midnight UK time) and per-minute rate limit; one reply at a time, retries for failed replies (not counted again), half-written replies settled after two minutes; memory (noted every six messages, never during a crisis, up to 40, see/add/change/delete, off forgets all); content encrypted per person (AES-256-GCM, HKDF from a master key outside the database); never shown to staff; clear chat, start over (the day's count stays), data export, deleted with the account | **Built, not connected.** The model adapter needs Anthropic's official SDK (`@anthropic-ai/sdk`), which hasn't been added, and `ANTHROPIC_API_KEY`; until then the server has no model and the app hides it. Verified with API tests and in the web build at phone size with a scripted stand-in, never with a real model. Production also refuses it without `COMPANION_ENCRYPTION_KEY` and `COMPANION_SIGNOFF` (§10.5: crisis protocol tested, disclosures in place, red-team results reviewed). Not done: red-teaming, evals of the persona and crisis check, age-appropriate design review |
| M15 | Premium on the web (Stripe): first one Premium tier, called UNDO+ in the app (a second, UNDUX, is M15b), with the plans listed in `STRIPE_PRICES`, read from Stripe (never typed into UNDO) and shown exactly as Stripe will charge (VAT mentioned only when the price includes it; automatic tax is not switched on); Stripe Checkout, then confirmed straight away on return as well as by Stripe's signed notifications (checked with the signing secret, five-minute window, each handled once, the subscription always re-read from Stripe so late or out-of-order notifications can't undo a change); Stripe's billing page for changing plan, card or cancelling (open to suspended accounts too); Premium worked out on each request from the stored subscription (active, trialing, or past_due while Stripe retries) or time given by an admin; benefits limited to what is built: more wheel spins a day (`PREMIUM_WHEEL_DAILY_SPINS`) and, while the discovery range is on, the range widened to two bands above (docs/01); a terms list before buying (auto-renewal, how to cancel, safety stays free, Premium never buys matches); subscriptions cancelled before an account is deleted (deletion refused if that fails) and when an account is banned (a failure is audited); admins can give Premium for 1 to 366 days with a reason, and remove it (audited, never to themselves); Premium in the data export and on the member in the console | **Built, not on sale.** The test copy is connected to Stripe in test mode (UNDO+ at £11.99 a month or £24.99 every 3 months, no real money). Going on sale needs Stripe's live mode: the business details and public pages Stripe asks for, then the live secret key, live prices, a live webhook signing secret and saved portal settings (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICES`). Verified with API tests and in the web build at phone size against a local stand-in for Stripe, and on the test copy against Stripe in test mode: plans load, a real checkout is created and opened, the billing page opens, and a test subscription made in Stripe turned UNDO+ on through Stripe's notification and off again when cancelled. Checkout turns Stripe's Managed Payments off (it is on by default for new accounts), so UNDO is the seller and handles VAT itself. Not done: App Store and Google Play purchases (the phone apps show Premium status only; Apple and Google require their own in-app purchase, e.g. through RevenueCat); **decisions needed:** the prices (§10.6 is a hypothesis to test), the refund policy and the 14-day cancellation right for digital services under the Consumer Contracts Regulations (Checkout should collect the waiver wording counsel approves), how Stripe handles failed renewals (choose cancel or mark unpaid after retries), and the DMCCA subscription rules expected in 2027 (reminders before renewal, easy exit). Ideas for later benefits, only if wanted: see who liked you and rewind a pass (both built for UNDUX in M15c); a profile boost was left out because the terms promise nobody can pay to be shown higher |
| M15b | UNDUX, a second tier above UNDO+, £29.99 a month in Stripe test mode: no daily limit on wheel spins (the 60-an-hour anti-automation limit stays, for everyone) and, while the discovery range is on, every band; these were the only paid limits in the app, so "unlimited everything" means these two (the other limits are anti-spam limits, the same for everyone, and AI Best Friend isn't connected yet); M15c adds two features to make it worth its price. The tier a price buys comes from the `undo_tier` label on its Stripe product (no label = UNDO+, an unknown label is never sold) and is stored on the subscription (read with the product each time Stripe is asked; kept when Stripe's answer doesn't include it); admins can give either tier; the highest tier someone has wins. Membership screen with a UNDO+ / UNDUX switch; "Manage subscription" opens Stripe's billing page, set up to switch between the two (moving up charged straight away, prorated; moving down at the next renewal; quantity changes off). `STRIPE_PRICES` can list up to 6 prices | **Built, not on sale** (same as M15). Verified with API tests, in the web build at phone size against a local stand-in for Stripe (buying, switching up in the billing page, unlimited spins, console grant), and on the test copy against Stripe in test mode. Answered by M15c |
| M15c | UNDUX extras. **See who likes you**: `GET /v1/likes` gives everyone the number of people who liked them and whom they haven't decided on; only UNDUX gets who (newest first, the newest 100 at a time; nothing about them is sent otherwise), on a "Likes you" screen where they like back (a match straight away) or pass. A like is only counted or listed while the two could still match, with the same checks as Discover (both people's filters, blocks either way, banned, suspended, hidden or unverified accounts, passes either way). **Undo a pass**: `POST /v1/swipes/undo-pass` takes back the newest pass from the last 24 hours (repeat for earlier ones; people no longer available are skipped and their pass stays; one at a time per member) and the person comes back to the top of Discover; nobody is told. Not added on purpose: profile boosts or anything that buys a higher place (the terms promise nobody can pay to be shown higher), and paywalls on safety or privacy. How discovery works explains both, including that someone with UNDUX may see that you liked them. **Before launch:** the privacy notice must say this too. | **Built, not on sale** (same as M15). Verified with API tests (counts, UNDUX-only names, every exclusion, the 24-hour limit, concurrent undos) and in the web build at phone size against a local stand-in for Stripe (count and locked screen with UNDO+, "See UNDUX", liking back to a match with UNDUX, pass then undo) |
| M16 | Learned compatibility | Needs real usage data from the beta |

## 10.2c Dating section (brief of December 2026)

Built in five phases, each stopped for review before the next.

| Phase | Content | Status |
| --- | --- | --- |
| D1 Core | Age check with Stripe Identity (photo ID matched to a live selfie; under-18 IDs close the account and the app says why); intent tags Relationship, Casual and Friends (any of them; people are shown to each other only when they share one; migration 0015 carried over everyone's old choice); up to three profile prompts from a fixed list; tabs Discover (People, Wheel, Mutuals), Matches and Profile; dark by default with an Appearance setting; Report and Block under every profile card. Discovery, likes, matching, chat (text, voice, photos), unmatch, the moderation console, rounded distance only and rate limits were already built | **Built** (checked in a browser at phone size against a stand-in for Stripe's page). The test copy keeps the development age check until a restricted Stripe key is added |
| D2 | Voice First: one voice setting, Off / On / Voice First (migration 0017 kept everyone's old choice); with Voice First a new match can only send a 5–60 s voice note until the person replies, then text, photos and plans unlock; waveform as before; shown on their card. Soundtrack: up to 6 songs from Apple's iTunes Search API, searched from the app (cached for a day, 15 a minute), Apple-only links checked by the server, 10 seconds of Apple's preview, Listen on Apple Music, music match % with the reason | **Built** (checked in a browser at phone size with a test microphone and real iTunes searches and previews). Transcripts are left for later, to use the phone's own speech recognition. **Before launch**: check Apple's terms for the Search API, previews and Apple Music links (not checked from here) |
| D3 | Profile Coach: describe yourself, honest photo feedback with a score out of 10 and labels, suggested order (Use this order), three bios in your own voice, prompt help; 5 a day; never name, age, gender or location sent. Spark: the same question for both after a match, private answers revealed when both reply, light choices first then deeper open questions, a 6-step chemistry bar, a first-date idea when it fills, up to 12 questions; written from public profiles only, never the chat; paused while Voice First applies. Both use Claude through the official package, from the server only (migration 0019) | **Built** (API tests with a scripted stand-in for Claude and a test of the real package against a fake Anthropic server; checked in a browser at phone size with the stand-in, then on the test copy with Claude once the key is added). **Before launch**: the privacy notice must say that Anthropic processes photos and profile text for these features, and the DPIA and records of processing need Anthropic as a processor (check its commercial terms and data processing addendum, and the transfer to the US) |
| D4 | Matchmaker: a friend picks two of their Connections and writes why they'd click; each says yes or no privately (a no is never shown, and is remembered for 90 days so they aren't asked again); "Friends can introduce me" setting; optional blind date set-up. Blind Date: a pool with a time window, an area and a vibe; matched with no photos (cards and chat show a placeholder, photo messages refused); a public venue suggested from OpenStreetMap; photos reveal only when both tap reveal, from an hour after the start; verified members only. Safety: a trusted contact, **Share** by email with a private safety link, a check-in timer with I'm OK, 30 more minutes, **Check on me**, and an email if a check-in is missed (migration 0020) | **Built** (API tests; checked in a browser at phone size with stand-ins for OpenStreetMap; on the test copy against the real OpenStreetMap services). Real emails need SMTP. **Before launch**: a paid or own geocoder and venue source (Nominatim and public Overpass policies, README), the privacy notice and DPIA must cover trusted-contact emails (a third person's email address, the other person's first name and age shared with them), and the verified-only rule needs Stripe Identity live (the development check counts as verified outside production) |
| D5 | IRL events: concerts, raves, club nights and parties near you and in nearby cities from the Ticketmaster Discovery API; I'm going, and who else is going (opt-in, off by default). IRL plans: title, time, area, cap, vibe and friends / dating / both; ask to join, host approves, a group chat made automatically, exact address only for approved people. Right Now: 1–4 hours, coffee / food / drinks / walk / casual (casual only for people with the Casual tag), people within 10 km free for the same, both must accept, ends by itself, verified only, a public venue suggested. Five tabs: Discover, Matches, IRL, Right Now, Profile. Rate limits on plan creation (3 a day, 10 a week, 5 coming up), joins, group messages, asks and intros, as well as the existing likes and messages | **Built** (API tests, including hand-written Ticketmaster and OpenStreetMap answers; checked in a browser at phone size with stand-ins). **Skiddle is not connected**: its API is non-commercial without written approval and its format couldn't be checked. Ticketmaster needs `TICKETMASTER_API_KEY`, and **before launch** Ticketmaster's written agreement (its API terms forbid deriving revenue from it) and a privacy notice covering it |

**Decision needed, voice messages (record in the illegal content risk assessment).**
[01](01-product-analysis.md) planned to send voice through the same pipeline as photos. As built,
voice messages are treated like text: delivered at once, with no automated or human check before
the recipient hears them. Reasons: there is no hash list for audio, an automated check needs a
speech-to-text and classification vendor, and holding every voice note for a person to listen to
would make the feature too slow to be useful and costly to staff. Mitigations in place: only after
the other person has replied (except for people who chose Voice First, who ask matches to open
with a voice note and so can receive one before they've written; that opener is 5 to 60 seconds),
a one-minute limit, rate limits (30 an hour, 150 a day), recipients can turn voice messages off,
Report on the conversation keeps a copy for the moderator even after the block removes the
original, and the files are deleted when the match ends. Transcripts are planned with the phone's
own speech recognition (an accessibility gap today for deaf and hard-of-hearing members); automated
screening would still need a vendor.

**Risk note, image messages (record in the illegal content risk assessment).** The planned pipeline
is automated scan, hash matching (CSAM and intimate image abuse) and then a human queue
([07](07-system-architecture.md), media pipeline). Neither the scanning vendor nor hash-list access
exists yet ([05](05-partnerships.md)), so what is built is the documented fallback: **human review
of every chat photo before the recipient can open it**, which is weaker. It depends on the queue
being staffed (photos wait until someone decides), and nothing flags known illegal images
automatically. Mitigations in place: photos only after the other person has replied, blurred until
tapped, rejected photos kept (not deleted) so they can be preserved for the incident runbook, a
copy in every report's evidence, and Report from the full-screen view. Hash matching and an
automated scan should be added before public launch (gate below).

**Risk note, meeting in person (record in the risk assessments).** Blind Date, Right Now and IRL
plans move people from chat to a real place, and Right Now shows that someone is nearby and free
right now, which could help someone find a person who doesn't want to be found. Mitigations in
place: verified members only for Blind Date and Right Now; both people must say yes; locations are
snapped to a grid before they're stored and distances are shown rounded to whole kilometres; Right
Now only reaches 10 km and ends by itself; blocks hide people both ways everywhere; a suggested
public venue for every first meet; a plan's exact address only for people the host approves;
declines are never shown; Report and Block in every chat and on every card; and the trusted-contact
check-in with Check on me. Not built: in-app emergency calling beyond showing the number, live
location sharing, and venue partners (the suggested place is never checked or booked).

## 10.3 Team and cost estimate

Assumptions: UK employees; salary ranges are typical London market estimates (*Estimate* — validate
against current salary surveys); on-costs ≈ 25% (employer National Insurance at 15% above the
threshold, pension, benefits, equipment). Founders' own time is not costed.

| Role | Salary range | Phases |
| --- | --- | --- |
| Tech lead / senior full-stack engineer | £90k–£115k | 1–5 |
| Senior React Native engineer | £75k–£95k | 1–5 |
| Backend engineer | £65k–£85k | 1–5 |
| Product designer | £55k–£75k | 1–5 (can start part-time/contract) |
| Trust & safety lead | £55k–£75k | 2–5 (part-time advisory in Phase 1) |
| Moderators (in-house or outsourced) | see [04](04-infrastructure-and-costs.md) §4.3 | 2–5 |
| Commercial / partnerships lead | £55k–£75k + commission | 4–5 |

| Phase | Team | People cost (loaded) | Moderation operations (only if Stranger Chat is live) | Legal & compliance | Vendors & infrastructure | **Phase total (estimate)** |
| --- | --- | --- | --- | --- | --- | --- |
| 0–1 (≈ 5 months) | 4 (tech lead, RN, backend, designer) + part-time T&S advisor | £155k–£205k | — | £15k–£35k (DPIA, terms, privacy notice, OSA assessments) | £5k–£10k | **£175k–£250k** |
| 2 (≈ 4 months) | + T&S lead | £142k–£185k | £0–£51k | £8k–£20k | £30k–£60k (age checks at launch volume, video, moderation APIs) | **£180k–£316k** |
| 3 (≈ 3 months) | same | £106k–£139k | £0–£38k | £5k–£15k (subscription terms, AI safety case) | £20k–£60k (AI inference, moderation) | **£131k–£252k** |
| 4 (≈ 5 months) | + commercial lead | £206k–£271k | £0–£64k | £10k–£25k (business terms, payments, ads policy) | £25k–£60k | **£241k–£420k** |
| **To end of Phase 4 (≈ 17 months)** | | | | | | **≈ £0.73m–£1.24m** |

How the people cost is calculated: the sum of the salary ranges for the roles in post × 1.25 on-costs
× months / 12 (for example Phase 0–1: £285k–£370k salaries → £356k–£463k loaded per year → 5 months).
Moderation uses the £7.6k–£12.7k per month range from [04](04-infrastructure-and-costs.md) §4.3.

Not included: marketing and user acquisition (the largest variable in consumer social; a London
launch typically needs a dedicated budget for events, creators and referral incentives), office,
insurance (cyber, professional indemnity), accountancy, and contingency (add 15–20%).

A cheaper path — a founder plus two engineers using contractors for design and legal — can reach a
closed beta for roughly half the Phase 0–1 figure, but trust & safety operations cannot be skipped
once real users can meet each other.

## 10.4 Success metrics per phase

| Metric | Why | Target (hypothesis to validate in beta) |
| --- | --- | --- |
| Verified sign-up completion | Age assurance is a funnel step; vendors differ | ≥ 70% of started sign-ups |
| Profile completion with ≥ 1 approved photo | Supply quality | ≥ 80% of verified users |
| Matches per active user per week | Core value | ≥ 2 |
| Conversations with ≥ 3 messages each way | Real connection, not just matches | ≥ 30% of matches |
| D1 / D7 / D30 retention | Habit | 40% / 25% / 15% at beta; improve in Phase 2 |
| Reports per 1,000 DAU and median time to action | Safety | Track; action CSEA/underage within 1 hour |
| Outings confirmed per 1,000 matches (Phase 2+) | "Meet differently" in practice | Track from Planner Lite |
| Premium conversion, churn | Revenue | 3–5% of MAU; monthly churn < 15% |

## 10.5 Go / no-go gates

| Gate | Before | Must be true |
| --- | --- | --- |
| Closed beta | Inviting the first real users | HEAA vendor live (not the development provider); illegal content risk assessment and children's access assessment recorded; privacy notice and terms live; moderation queue staffed daily; incident runbooks written |
| Public launch | App store release | Pen test done and high findings fixed; DPIA signed off; report SLA met for 4 weeks in beta |
| Stranger Chat | Turning it on for anyone | Written App Review guidance or a successful review with the feature; liveness checks live; on-device and server moderation live; hash-list access; moderators on shift for all open hours; red-team sessions run |
| Discovery bands | Using bands in ranking | Fairness review done; "How discovery works" page live; band included in data export |
| Sensitive-attribute filters | Collecting ethnicity / skin tone | Consent flow reviewed by counsel; blind-index storage live; DPIA updated |
| Voice messages | Public launch with voice in chat | Risk assessment records that voice messages are delivered unreviewed (like text) with the mitigations above, or a speech-to-text and audio-screening vendor is live; moderators can play report copies; the decision above is signed off |
| Image messages | Public launch with photos in chat | Chat-photo queue staffed with a response target; risk assessment records the human-review-only fallback, or hash matching (IWF / PhotoDNA / Safer) and an automated scan are live; CSEA incident runbook covers chat photos |
| AI Best Friend | Any user access | Crisis protocol tested; disclosures in place; red-team results reviewed |
| Book on UNDO | Taking money | Stripe Connect live; business terms, refund policy and price display reviewed; webhook-only confirmation tested |

## 10.6 Pricing research and hypothesis (UK)

**Market research (published UK prices found December 2026; sources disagree, so these are ranges):**

| Product | 1-month price found | Notes |
| --- | --- | --- |
| Tinder Plus | £17.48–£24.99 | Longer plans much cheaper per month (e.g. ~£8.84/month on 6 months); under-29 discounts in the UK |
| Tinder Gold | £26.48–£39.99 | |
| Tinder Platinum | £35.00–£49.99 | |
| Hinge+ | £24.99–£29.99 | 3 months £49.99; 6 months £74.99 (Guardian-reported figures) |
| HingeX | £44.99 | 3 months £89.99; 6 months £129.99 |
| Bumble Premium | ~£39.99 | Older source; also £16.99/week |

**UNDO Premium hypothesis (to test, not to launch blindly):**

- One Premium tier at launch (simpler to explain; second tier only if data shows demand).
- Test monthly price points of **£14.99, £19.99 and £24.99** — positioned at or below the entry tiers
  above, because UNDO is new and must earn trust.
- Offer 3-month and 6-month terms at a meaningful discount (test ~30% and ~45% per-month savings,
  in line with competitors' long-term discounts).
- No age-based pricing at launch (simpler and avoids age-discrimination questions).
- Validate with: a fake-door-free method (real purchase flows in beta with real prices), store price
  experiments where available, and a survey (Van Westendorp) among beta users.

Planner revenue hypotheses to validate with venues: booking fee or commission on Book on UNDO
(competitor marketplaces typically take a percentage per booking), affiliate commission on partner
redirects (set per programme), and sponsored placements sold as fixed-fee monthly packages first
(simpler for small venues), with cost-per-click once the self-serve dashboard exists.

## Sources (pricing)

- mobiletopup.co.uk Tinder Plus price guide: https://www.mobiletopup.co.uk/infos/tinder-plus/tinder-plus-subscription-price
- datingroo Tinder pricing: https://datingroo.co.uk/tinder/pricing/
- Grazia (Bumble Premium UK): https://graziadaily.co.uk/life/in-the-news/cost-of-dating-app-thirties-premium
- Guardian (via Magzter) on UK dating app costs, Hinge+ and HingeX: https://www.magzter.com/ja/stories/newspaper/The-Guardian/THE-PRICE-OF-LOVE-HOW-MUCH-DOES-DATING-COST-AND-WHO-PAYS-THE-BILL
- TinderProfile.ai, Hinge+ UK pricing (Jan 2026): https://tinderprofile.ai/en-gb/blog/is-hinge-plus-worth-it/
