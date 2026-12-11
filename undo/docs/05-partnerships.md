# 5. Features that need external commercial partnerships

"Self-serve" means we can sign up online and start building today. "Contract" means a sales
conversation, a signed agreement or an approval is needed before the feature can work in
production. Nothing in the app will claim a partnership exists until the agreement is signed and the
integration is live; the capabilities registry (see [07-system-architecture.md](07-system-architecture.md))
enforces that.

| Feature | Partner type | Candidates | Self-serve or contract | What we build before the deal | Fallback if no deal |
| --- | --- | --- | --- | --- | --- |
| Age assurance (Phase 1) | Age assurance / identity vendor | **Chosen: Stripe Identity** (photo ID + live selfie match; built). Alternatives: Yoti, Persona, Veriff, Didit | Self-serve with the Stripe account; per-verification fee | Built: `AGE_ASSURANCE_PROVIDER=stripe_identity` with a restricted key that can read the date of birth; webhooks plus a direct check on return | Needs a live restricted key, and a legal sign-off that it meets Ofcom's highly effective bar |
| Selfie liveness / verified badge (Phase 2) | Same as above | Same vendors | Contract | Same interface | Feature absent |
| CSAM and intimate-image hash matching (Phase 1–2) | Child-safety organisations, tech providers | Internet Watch Foundation membership (hash list), Microsoft PhotoDNA, Thorn Safer, StopNCII hashes for intimate image abuse | Application / membership | Hash-matching hook in the media pipeline | Automated classifier + human review only (weaker; document in risk assessment) |
| Visual and text moderation | Moderation API | Hive, Amazon Rekognition, others | Rekognition self-serve; Hive annual contract | `ModerationProvider` interface | Human pre-moderation queue (works at beta scale) |
| Live video | Real-time media | LiveKit Cloud (self-host later) | Self-serve | — | Self-hosted LiveKit |
| Payments: subscriptions | App stores, subscription infrastructure | Apple, Google, RevenueCat, Stripe Billing (web) | Self-serve | Entitlements service | — |
| Payments: Planner bookings | Marketplace payments | Stripe Connect | Self-serve with platform review | Booking state machine | Redirect-only Planner |
| Cinema listings and showtimes | Data licensors | UK Cinema API (published £49/month Pro plan), MovieGlu (quote; free sandbox) | Subscription / quote | Listings import pipeline | Venue pages without showtimes |
| Cinema ticket booking inside UNDO (e.g. ODEON, Vue, Cineworld, independents) | Cinema operators and their ticketing systems | Direct agreement; many chains run on Vista or similar cinema systems | **Contract** (no public booking APIs found) | Deep links to the operator's own booking page | Redirect booking (labelled "Book with ODEON") |
| Concerts, comedy, theatre, sport (IRL → Events) | Ticketing platforms | **Built: Ticketmaster Discovery API** (self-serve key, 5,000 calls a day, 5 a second) + affiliate programme via Impact; Skiddle API (non-commercial by default — commercial use needs written approval; **not connected**) and Skiddle affiliate programme; DICE, See Tickets, Eventbrite (partner programmes) | API key self-serve, **but the Ticketmaster API terms forbid deriving revenue from it**, so a paid app needs Ticketmaster's written agreement; Skiddle needs commercial approval | Built: `TICKETMASTER_API_KEY` turns on listings near the member, with attribution, cached 15 minutes; tickets open on Ticketmaster | Events created by venues in our dashboard |
| Restaurants, bars | Reservation platforms | OpenTable, ResDiary, SevenRooms, DesignMyNight (partner APIs) | Contract | "Plan only" listings, redirect links | Plan only |
| Activities (bowling, karting, escape rooms, mini golf) | Operators and activity marketplaces | Direct venue partners via our dashboard; GetYourGuide / Viator partner programmes for attractions | Venue self-serve on UNDO; marketplace partner programmes | Business dashboard, availability, Stripe Connect | Plan only |
| Area search and public venue suggestions (Blind Date, Right Now, blind intros, IRL plans) | Open map data | **Built: OpenStreetMap** — Nominatim for area search, public Overpass API servers for venues (overpass-api.de, then private.coffee, then Nominatim's place-type search as a fallback); alternatives for launch: a paid OSM-based geocoder, Google Places, Foursquare, or UNDO's own Nominatim and Overpass servers | Free, no key; **usage policies apply** (Nominatim: at most 1 request a second, named application, caching, no autocomplete, access can be withdrawn; Overpass public servers: fair use, about 10,000 requests a day on the main instance). Data under the ODbL, credited as © OpenStreetMap contributors | Built: `NOMINATIM_URL` / `OVERPASS_URL` with caching and spacing (README, "Places and events") | The app tells people to pick a busy public place themselves |
| Venue data enrichment | Places APIs | Google Places, Foursquare | Self-serve, billed | Import + attribution display | Manual listings |
| Calendar integration | Device calendars, iCalendar | `.ics` files; device calendar access (EventKit / Android Calendar Provider via Expo) | No partnership needed | Built in Phase 4 | — |
| Spark, Profile Coach, AI Best Friend | Model provider | Anthropic (Claude API) | Self-serve | — | — |
| Sponsored placements (ODEON, Vue, venues) | Advertisers | Direct sales first, self-serve dashboard later | Contract per advertiser (insertion order) until self-serve billing exists | Campaigns, placements, reporting | — |
| Push notifications | Platform services | APNs, FCM (via Expo push service) | Self-serve | — | — |
| SMS and email | Messaging providers | Twilio Verify, Amazon SES / Postmark | Self-serve | `Mailer` / `SmsSender` interfaces | Email-only sign-up |

## 5.1 How to approach big brands (ODEON, Vue and similar)

Large operators will not integrate with an unproven platform. The plan is built so they do not have
to:

1. **Launch with redirects.** UNDO lists their cinemas and showtimes (from a licensed showtimes
   provider) and sends users to their own booking page. That gives them measurable, free traffic.
2. **Track attributed clicks and, where the partner supports it, conversions.** After a few months
   we can show a chain: "UNDO sent you N bookers in London, mostly groups of 2–4 on weekday
   evenings."
3. **Offer sponsored placement first** (simple insertion order, no integration). The sponsored slot
   sits above organic results, labelled "Sponsored", and never hides competitors.
4. **Then propose integrated booking** (commission per ticket) once volume justifies their
   engineering time.

## 5.2 Small venues first

The business dashboard lets an independent venue (a bowling alley, a comedy club, a café with events)
create listings, set availability and receive payments through Stripe Connect within a day, without
any API work. This is the only path to genuine in-app booking at launch, and it creates the supply
that makes the Planner useful before national partners arrive.
