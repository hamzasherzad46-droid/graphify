# 1. Product analysis

UNDO is an 18+ social discovery platform with five pillars: **discovery** (deck, Wheel, Mutuals),
**live meeting** (Stranger Chat), **conversation** (matching and messaging), **companionship**
(AI Best Friend) and **real-world experiences** (Planner, venues, sponsored placements).

This document reads the brief feature by feature and records what each one really needs, where it
is risky, and what we recommend changing. Where a recommendation changes the brief, it is marked
**Decision needed** so the product owner can accept or reject it.

> This analysis is product and engineering work, not legal advice. Every legal point here must be
> confirmed by a UK solicitor who practises in data protection, online safety and consumer law
> before launch. See [03-legal-and-regulatory.md](03-legal-and-regulatory.md).

---

## 1.1 What makes UNDO different (and what must stay true)

| Differentiator | Why it matters | What would break it |
| --- | --- | --- |
| One app for dating **and** friendship **and** groups | Most competitors split these (Tinder/Hinge vs Bumble BFF vs Meetup) | A UI that forces a "dating" frame on friendship users |
| The Wheel instead of an endless swipe deck | A distinctive, finite, playful ritual; daily spins create a habit without infinite scrolling | Casino styling, pay-to-spin mechanics, dishonest "random" claims |
| Live meeting (Stranger Chat) inside a verified network | Instant human contact that anonymous chat apps cannot make safe | Anonymous accounts, weak age checks, slow moderation |
| Mutuals | Trust: "we have three people in common" is the strongest safety signal in social discovery | Exposing someone's friend list without their permission |
| Planner | Moves people off the app and into real life; it is also the main non-subscription revenue | Fake "book now" buttons, hidden fees, paid results disguised as organic |

Apple's App Review Guideline 4.3(b) says dating apps are "well established on the App Store" and new
submissions are not accepted "unless they offer a meaningfully different or improved experience".
The differentiators above are therefore not just branding: they are what gets UNDO through review.
The store listing and review notes must lead with them.

---

## 1.2 Feature-by-feature analysis

### Registration and profiles (brief §2)

**Needs:** email and phone sign-up, Sign in with Apple and Google, email/SMS one-time codes, photo
upload with moderation, structured profile fields, privacy settings, account deletion inside the app
(Apple 5.1.1(v)), data export.

**Findings**

- **Sign in with Apple is mandatory if Google sign-in is offered** (Apple 4.8 requires an equivalent
  privacy-focused login whenever a third-party login is used).
- **Self-declared date of birth is not enough.** Ofcom's guidance says a user-to-user service can
  only conclude that children cannot normally access it if it uses *highly effective age assurance*
  (HEAA) plus access controls. Self-declaration, general terms and debit cards are not HEAA.
  UNDO must run an HEAA check (facial age estimation, photo-ID matching, digital ID, open banking,
  credit card check or mobile network operator check) **before** any user can be seen by, or
  interact with, other users.
- Photos carry GPS EXIF metadata. Every uploaded image must be re-encoded server-side so metadata
  never reaches other users.
- Exact location must never be exposed. Distances must be computed from a snapped (coarse) location
  and rounded, otherwise trilateration attacks can find a user's home (a known attack on dating apps).
- Gender identity and "who I want to see" reveal sexual orientation, which is **special category
  data** under UK GDPR Article 9. Collecting it needs explicit consent and a DPIA.

### The Discovery Wheel (brief §3)

**Needs:** a physics-based wheel animation running on the UI thread at 60/120 fps on iOS and
Android, haptics, a sound design with a mute control, a server-side selection service, daily spin
allowances, and a "why this person" explanation.

**Findings**

- **Selection happens on the server before the animation starts.** The client animates to a
  result it was given; it never decides who is shown. This keeps allowances tamper-proof and makes
  the explanation honest.
- **Honest randomness.** In Random mode the server draws uniformly at random from people who pass
  the *hard* filters (both people's age, distance and gender preferences, blocks, safety status).
  That is the only filtering, and the explanation screen says so in plain words: "Random among
  people who match your basic preferences and whose preferences you match." No hidden ranking is
  applied in Random mode. Compatibility mode is ranked and says what it ranked on.
- **Avoid gambling cues.** No coins, slot sounds, "jackpot" language, near-miss effects or paid
  re-spins. Apple 3.1.1 requires odds disclosure for paid randomised items; we avoid the question by
  not selling spins individually at launch (extra spins are a Premium allowance).
- Segments on the wheel show categories or blurred silhouettes, not a grid of real faces, so the
  wheel never becomes a way of "rating" people (Apple 1.2 prohibits "objectification of real people
  (such as 'hot-or-not' voting)").

### Stranger Chat — live random video (brief §4)

This is the highest-risk feature in the brief, for three independent reasons.

1. **App store policy.** Apple's App Review Guideline 1.2 now says: *"Apps with user-generated
   content or services that end up being used primarily for pornographic content, Chatroulette-style
   experiences, random or anonymous chat, objectification of real people (such as "hot-or-not"
   voting), making physical threats, or bullying do not belong on the App Store and may be removed
   without notice."* Google Play has published a policy update that brings random-chat and
   anonymous-chat apps under its Age-Restricted Content and Functionality policy (effective
   26 August 2026) and its Child Safety Standards policy. Apple and Google removed OmeTV from their
   Australian stores in October 2025 after action by Australia's eSafety Commissioner over child
   grooming.
2. **Regulation.** Under the Online Safety Act, live video between strangers is a recognised risk
   factor for grooming, cyberflashing (a priority offence since January 2026) and intimate image
   abuse. Ofcom's additional safety measures (consulted on in June 2025, statement published 2026)
   add proactive technology, hash matching and livestreaming measures to the codes of practice.
3. **Cost.** Moderating live video is the most expensive operation in the product (see
   [04-infrastructure-and-costs.md](04-infrastructure-and-costs.md)).

Azar (Hyperconnect, part of Match Group) still operates a random video chat app on the App Store
with an 18+ / 17+ rating, which shows the category is not banned outright when the app is not
*primarily* anonymous random chat and is heavily moderated. That is the position UNDO must be able
to demonstrate.

**Recommended design (changes the brief) — Decision needed**

| Brief says | We recommend | Why |
| --- | --- | --- |
| Connect with "an available stranger" | Connect only verified adults: HEAA age check **and** selfie liveness check passed, account at least 24 hours old, no recent safety actions | Removes anonymity; bans stick to a verified person, not a throwaway account |
| Random matching | Keep, but every participant sees the other's verified first name, age, country and profile photo before video starts | "Not anonymous" is the clearest line against Apple 1.2 |
| Video on connect | Video starts blurred; each side can reveal after a few seconds, and either can skip without revealing | Reduces cyberflashing exposure at the moment of highest risk |
| Report and block | One-tap report that ends the call, blocks, and attaches the last few seconds of sampled frames from the reporter's own device as evidence (disclosed in the rules) | Evidence for moderators without recording every call |
| Moderation | On-device nudity detection on the incoming stream (blur instantly), server-side sampling of frames to a moderation API, hash matching on any captured evidence, human moderators on shift whenever Stranger Chat is open | Defence in depth; Ofcom expects proactive measures for high-risk functionality |
| Always open | Open only during staffed hours at launch (for example 18:00–01:00 UK time) | Staffing cost is the constraint; an unstaffed live service is not defensible |
| Ship on iOS at launch | Ship on web and Android first; submit to Apple with a written safety case and request guidance from App Review before relying on iOS | A removal "without notice" would hit the whole app, not just this feature |

The feature also leaks IP addresses if built peer-to-peer. All media must be relayed through the
media server (LiveKit SFU) so strangers never learn each other's IP address.

### Premium discovery tiers (brief §5)

The brief asks for private tiers, a fair cold start, and Premium control over the range of tiers a
user can browse, without claiming attractiveness can be measured.

**Findings**

- Any score built from "how often people like this profile" is, in practice, a **desirability
  score**. Tinder used such a score (an "Elo" rating) and publicly moved away from it in 2019. Public
  research on dating platforms has repeatedly found that such scores reproduce racial and other
  biases present in users' choices. If UNDO also offers ethnicity filters (§6), the two features
  interact: a group that other users filter out more often will also drift to lower bands.
- **"Private" cannot mean hidden from the user themselves.** Under UK GDPR Article 15 a user can
  request their personal data, which includes a score held about them, and Articles 13–14 require
  meaningful information about profiling. Private must mean *never shown to other users and never
  shown as a number in the product*.
- Selling access to a wider band is lawful if it is described accurately before purchase: Premium
  widens who you *can be shown*; it never guarantees visibility, attention or matches.

**Recommended design (see [08-database-schema.md](08-database-schema.md) for the table)**

- Call it **discovery range**, not "tier" or "level", anywhere users can see it.
- Compute a private **engagement band** (1–10) from a Bayesian estimate of the rate at which people
  who were shown the profile chose to like it, weighted by how *selective* each liker is, with a
  prior equal to the population median. A new profile therefore starts in the middle, not at the
  bottom, and gets a guaranteed exploration share of impressions for its first two weeks.
- Never use photos, inferred appearance or any special category data as an input.
- Free users browse their own band and every band below it, plus a small exploration share of the
  band above. Premium users can widen the range up to two bands above their own (UNDUX, the
  higher tier added later, covers every band). Nobody is ever told "you are a 6".
- Publish a plain-English "How discovery works" page and include the band in data exports.
- Run a quarterly fairness audit: band distributions by self-declared ethnicity and gender (only for
  users who consented to ethnicity processing, aggregated, minimum cell sizes). If a group is
  systematically lower, adjust the model, not the people.

**Decision needed:** The product owner should confirm the band model is acceptable *after* reading
the fairness section of [03-legal-and-regulatory.md](03-legal-and-regulatory.md). An alternative
with less legal and reputational risk is to drop the band entirely and offer Premium "wider range"
filters on objective attributes only (distance, age, languages, intentions).

### Ethnicity and skin-tone preferences (brief §6)

**Findings**

- Racial or ethnic origin is special category data (UK GDPR Art. 9). Self-declared skin tone can
  reveal it and must be treated the same way. A user's *preference* about other people's ethnicity is
  also sensitive and gets the same protection.
- The lawful basis is **explicit consent** (Art. 9(2)(a)), separate from the terms of service, freely
  given (the app must work fully without it), specific, recorded with a version, and withdrawable at
  any time, with deletion on withdrawal.
- **No inference.** The brief already forbids inferring ethnicity or skin tone from photos or using
  facial recognition for it. The system design makes this structural: these fields can only be
  written by the user through one endpoint.
- **Never used for ranking, the engagement band, advertising, analytics segments or AI context.**
  They are used for one thing only: filtering, and only when the *searching* user has set a
  preference and the *searched* user has declared a value with consent.
- Reputational context: several dating apps removed ethnicity filters in 2020 (Grindr among them),
  others kept them on the basis that minority users asked for them. UNDO's design should be
  defensible either way: optional, consented, never default, never inferred, never used in ranking.

**Storage design:** a separate table with column values stored as keyed blind indexes (HMAC with a
key held in the key management service), so a database dump alone does not reveal anyone's
ethnicity, while equality filtering still works. Access to the table is restricted to the discovery
service's database role. See [07-system-architecture.md](07-system-architecture.md).

### Mutuals (brief §7)

**Findings**

- Showing "you and Sam know Alex" discloses part of Alex's connection list to Sam. Each user must
  control whether they can appear as a shared connection (`mutuals_visibility`), with clear notice
  at the moment a connection is accepted.
- **Contact discovery processes non-users' phone numbers.** Hashing phone numbers is not
  anonymisation (the number space is small enough to brute-force). The recommended design is
  *transient matching*: the device sends normalised numbers over TLS, the server matches them
  against a keyed hash of registered, opted-in users' verified numbers in memory, returns matches and
  keeps nothing else. Only matched user IDs are stored, only with the uploader's consent, and only
  users who opted in to being found by phone number can be matched. A legitimate interests
  assessment is required for the non-user side.
- Connections created inside UNDO are the default source. Contact discovery is optional and off by
  default.

### AI Best Friend (brief §8)

**Findings**

- Must say clearly and repeatedly that it is an AI (EU AI Act Art. 50 transparency obligations apply
  from 2 August 2026 for EU users; California SB 243 has applied to companion chatbots since
  January 2026; New York's AI companion law since 5 November 2025). Building to the strictest of
  these from day one costs little.
- Needs a **crisis protocol**: detection of self-harm and suicide signals, a switch to a serious,
  supportive mode, and signposting to UK services (Samaritans 116 123, NHS 111, 999 in an
  emergency) or local equivalents by country. It must never claim to be a therapist or give
  clinical advice.
- Must never be presented as a real person, never be inserted into human conversations without the
  user's action, and never send messages to matches on the user's behalf. "Help me reply" produces a
  draft the user edits and sends.
- Memory must be visible, editable and deletable by the user. Conversations are excluded from
  advertising, analytics content and staff access except under a logged, report-linked process.
- Model and cost: see [04-infrastructure-and-costs.md](04-infrastructure-and-costs.md). Running cost
  per message is the main business constraint on the free tier.

### Planner (brief §9) and business partnerships (brief §10)

**Findings**

- **Direct in-app booking needs a supplier who lets us book.** Major UK cinema chains do not publish
  public booking APIs; ticketing platforms offer discovery APIs and affiliate links, not checkout.
  Real-world bookings must be paid with Stripe/Apple Pay, not in-app purchase (Apple 3.1.3(e)).
- So the Planner launches with three honest booking modes, each clearly labelled:
  1. **Book on UNDO** — inventory created by venues in the UNDO business dashboard, paid through
     Stripe Connect (UNDO as marketplace, venue as merchant of record or UNDO as commercial agent,
     to be decided with counsel). This is real in-app booking from day one for small venues.
  2. **Book with partner** — a redirect to the official seller (Ticketmaster via its Discovery API
     and affiliate programme, cinema showtimes via a licensed showtimes API with deep links),
     opened in an in-app browser with the partner's name shown.
  3. **Plan only** — venues without booking (restaurants, parks, free events): the group plans the
     time and place; nothing is sold.
- Collaborative planning (invite, vote on options, agree a time, shared itinerary, calendar export)
  needs **no partnership at all** and is UNDO's real differentiator. It should not wait for
  commercial deals.
- **Sponsored placements must be labelled** ("Sponsored") and must never remove or demote organic
  competitors below where they would otherwise appear except by the sponsored slot itself. UK
  consumer law (DMCCA 2024 unfair commercial practices, in force since 6 April 2025) bans paid
  promotion that is not made clear, and the retained Platform-to-Business Regulation requires
  intermediaries to tell business users the main ranking parameters, including any paid influence.
- **Drip pricing is banned** (DMCCA): any booking fee UNDO charges must be included in the price
  shown up front.
- Ad targeting may use city, category, date and price range only — never ethnicity, orientation,
  inferred interests from messages, or any other sensitive data.

### Messaging and matching (brief §11)

Straightforward technically; the hard parts are safety and scale:

- Image, voice and video messages are user-generated content and go through the same moderation
  pipeline as photos (automated scan, hash matching, then delivery). (As built, voice messages are
  delivered like text, with a copy kept in reports: see [10](10-roadmap.md) §10.2b.)
- Unsolicited nude images (cyberflashing) are a priority offence. Recommended: images from a match
  arrive blurred with a "this may be explicit" label when the classifier flags them; first images in
  a new conversation are blurred by default.
- Read receipts and typing indicators are privacy settings, not paid features.

### Free and Premium (brief §12)

The brief's free/premium split is sound, and it correctly keeps safety free. Competitor pricing
(UK, from published sources; see [10-roadmap.md](10-roadmap.md) §10.6) ranges from roughly £17 to
£25 per month for entry tiers (Tinder Plus, Hinge+) and £27 to £50 per month for upper tiers
(Tinder Gold and Platinum, HingeX, Bumble Premium), with steep discounts on longer terms and
age-based discounts on Tinder. A pricing *hypothesis* for testing is given in the roadmap.

On iOS and Android, digital subscriptions must use in-app purchase (Apple 3.1.1; Google Play
Billing), which takes 15–30%. The UK Competition and Markets Authority has consulted on a steering
requirement for Apple (2026) that would allow links to cheaper web purchase; no final decision was
found at the time of writing.

---

## 1.3 Product principles that follow from this analysis

1. **Server decides, client presents.** Allowances, selection, ranking, entitlements and safety
   state live on the server. The client never claims an outcome it was not given.
2. **Capabilities, not placeholders.** The server publishes which integrations are configured
   (`GET /v1/capabilities`). The app only shows a button when the thing behind it works. A feature
   that needs credentials we do not have is absent, not disabled-with-a-tooltip.
3. **Verified before visible.** No user can see or be seen by others until age assurance passes.
4. **Safety is free.** Blocking, reporting, unmatching, safety settings and appeals are never paid.
5. **Sensitive data is opt-in, minimal and quarantined.** Separate storage, separate consent,
   separate access path.
6. **Honest commerce.** Sponsored is labelled; fees are in the headline price; "random" means random.

## Sources

- Apple App Review Guidelines (1.2, 3.1.1, 3.1.3(e), 4.3(b), 4.8, 5.1.1(v)):
  https://developer.apple.com/app-store/review/guidelines/
- eSafety Commissioner, OmeTV removal (Oct 2025):
  https://www.esafety.gov.au/newsroom/media-releases/esafety-secures-removal-of-video-chat-service-used-for-child-grooming
- Google Play policy announcement on random and anonymous chat apps (2026):
  https://support.google.com/googleplay/android-developer/answer/17036597
- Ofcom, Age assurance and children's access statement (16 Jan 2025):
  https://www.ofcom.org.uk/online-safety/protecting-children/statement-age-assurance-and-childrens-access
- Ofcom, new priority offences — cyberflashing and serious self-harm:
  https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/statement-new-priority-offences-serious-self-harm-and-cyberflashing
- Ofcom, Additional Safety Measures statement:
  https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/online-safety-additional-safety-measures
- Morrison Foerster, New York and California AI companion laws:
  https://www.mofo.com/resources/insights/251120-new-york-and-california-enact-landmark-ai
- CMA proposed steering conduct requirement for Apple:
  https://www.gov.uk/government/consultations/proposed-steering-conduct-requirement-for-apples-mobile-platform
