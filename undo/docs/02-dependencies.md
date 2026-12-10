# 2. Technical dependencies

What has to exist before each feature can work. Arrows read "is needed by".

```mermaid
flowchart LR
  subgraph Foundation
    ID[Identity & sessions]
    AA[Age assurance HEAA]
    PR[Profiles & photos]
    MOD[Moderation pipeline<br/>scan + hash match + queue]
    RT[Realtime gateway<br/>WebSocket + pub/sub]
    NOTIF[Notifications<br/>push + email]
    AUD[Audit log & staff RBAC]
    CAP[Capabilities registry]
  end
  subgraph Social
    DISC[Discovery service<br/>filters + scoring]
    BAND[Engagement band]
    MATCH[Likes & matches]
    MSG[Messaging]
    WHEEL[Wheel]
    MUT[Mutuals & connections]
    SC[Stranger Chat]
    SENS[Sensitive attributes<br/>consent + blind index]
  end
  subgraph Monetisation
    ENT[Entitlements]
    IAP[App-store subscriptions<br/>RevenueCat]
    STR[Stripe & Stripe Connect]
  end
  subgraph Experiences
    PLAN[Planner: outings, votes]
    LIST[Listings & venues]
    BOOK[Bookings & refunds]
    BIZ[Business dashboard]
    ADS[Sponsored placements]
  end
  AI[AI Best Friend]
  ADMIN[Admin console]

  ID --> AA --> PR --> DISC
  PR --> MOD
  ID --> RT
  DISC --> MATCH --> MSG
  RT --> MSG
  MOD --> MSG
  DISC --> WHEEL
  ENT --> WHEEL
  BAND --> DISC
  SENS --> DISC
  ID --> MUT --> DISC
  AA --> SC
  MOD --> SC
  MATCH --> SC
  RT --> SC
  IAP --> ENT
  STR --> ENT
  ENT --> AI
  MSG --> PLAN
  LIST --> PLAN
  STR --> BOOK
  LIST --> BOOK
  BIZ --> LIST
  BIZ --> ADS
  STR --> ADS
  AUD --> ADMIN
  MOD --> ADMIN
  NOTIF --> MATCH
  NOTIF --> MSG
  NOTIF --> BOOK
  CAP --> ID
```

## 2.1 Critical path

1. **Identity → age assurance → profiles** is the spine. Nothing social can ship without it, and
   age assurance needs a signed vendor contract (lead time: weeks).
2. **Moderation pipeline before any user-generated media.** Photo upload, image messages and
   Stranger Chat all depend on it. At MVP scale it can be "automated scan + human approval queue";
   it cannot be "nothing".
3. **Realtime gateway** is shared by messaging (delivery, typing, receipts), match notifications,
   Stranger Chat signalling (queue state, partner found) and later Planner votes. Build it once,
   with a pub/sub abstraction so it scales from one process to many.
4. **Entitlements** decouple features from how they were paid for (Apple, Google, Stripe web,
   promotional grant). Wheel allowances, discovery range, AI quota and advanced filters all read
   entitlements, never store receipts directly.
5. **Listings model before bookings.** The business dashboard creates listings; bookings, ads and
   the Planner all reference listings.

## 2.2 Dependencies on third parties (lead times)

| Dependency | Needed by | Self-serve? | Typical lead time |
| --- | --- | --- | --- |
| Apple Developer Program, Google Play Console (organisation accounts need a D-U-N-S number) | Any store build | Yes | 1–3 weeks for organisation verification |
| Age assurance vendor (e.g. Yoti, Persona, Veriff) | Phase 1 launch | Partly (some self-serve tiers; most require a contract) | 2–6 weeks including DPA |
| SMS one-time codes (e.g. Twilio Verify) | Phone sign-up | Yes; UK alphanumeric sender may need registration | Days |
| Transactional email (Postmark / Amazon SES) | Email verification | Yes (SES needs production access request) | Days |
| Visual moderation API (e.g. Hive — annual contract for full access; Amazon Rekognition — pay-as-you-go) | Photo upload | Rekognition yes; Hive contract | Days to weeks |
| CSAM hash matching (Microsoft PhotoDNA, Thorn Safer, IWF hash list membership) | Any media | No — application / membership | 4–12 weeks |
| LiveKit Cloud | Stranger Chat | Yes | Days |
| RevenueCat + App Store Connect / Play subscriptions | Premium | Yes; store products need review | 1–2 weeks |
| Stripe (Billing) and Stripe Connect | Web Premium, Planner bookings | Yes; Connect platform profile needs review | 1–4 weeks |
| Anthropic API | Spark, Profile Coach, AI Best Friend | Yes; usage tier limits rise with spend | Days |
| Ticketmaster Discovery API + affiliate (Impact) | Planner redirects | API key self-serve; affiliate needs approval | 1–4 weeks |
| Cinema showtimes (MovieGlu or UK Cinema API) | Planner cinema | Quote / subscription | 1–4 weeks |
| Skiddle API | Planner nightlife | Non-commercial by default; commercial use needs written approval | Unknown |
| Google Places / Foursquare | Venue enrichment | Yes, billed | Days |

## 2.3 Internal dependencies that are easy to miss

- **Account deletion** touches every table. It must be designed in Phase 1 (cascade rules,
  anonymisation of messages the other person still sees, retention of minimal safety records).
- **Blocking** must be enforced in every query that returns a person or content: discovery, wheel,
  Mutuals, Stranger Chat queue, messaging, Planner invites, search. It is a cross-cutting filter,
  implemented once in the data access layer and covered by tests per surface.
- **Time zones and locales**: Planner times, quiet hours for notifications and staffed hours for
  Stranger Chat all need the user's time zone.
- **Audit logging** must exist before the first staff member gets console access, not after.
