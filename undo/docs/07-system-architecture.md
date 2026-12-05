# 7. System architecture

## 7.1 Context

```mermaid
flowchart TB
  subgraph Clients
    APP[UNDO app<br/>iOS · Android · web<br/>Expo / React Native]
    CON[Console<br/>admin · moderation · business<br/>Next.js]
  end

  subgraph AWS_London[AWS eu-west-2]
    WAF[WAF + load balancer]
    API[API modular monolith<br/>Fastify · REST /v1]
    RTG[Realtime gateway<br/>WebSocket]
    WRK[Workers<br/>BullMQ jobs]
    PG[(PostgreSQL<br/>Multi-AZ · PITR)]
    RDS[(Redis / Valkey<br/>pub/sub · queues · rate limits)]
    S3[(S3 media<br/>KMS encrypted)]
    CDN[CloudFront<br/>signed URLs]
    KMS[KMS + Secrets Manager]
  end

  subgraph Vendors
    LK[LiveKit SFU]
    AGE[Age assurance vendor]
    MODV[Moderation API + hash lists]
    LLM[Anthropic Claude API]
    PAY[Stripe · Stripe Connect]
    STORE[App Store · Google Play · RevenueCat]
    MSGV[Email · SMS · Push]
    TIX[Ticketing / showtimes APIs]
  end

  APP -- HTTPS --> WAF --> API
  APP -- WSS --> WAF --> RTG
  CON -- HTTPS + SSO --> WAF
  APP -- WebRTC media --> LK
  APP -- image GET --> CDN --> S3
  API --> PG
  API --> RDS
  RTG --> RDS
  WRK --> PG
  WRK --> RDS
  API --> S3
  WRK --> S3
  API --> KMS
  API --> LK
  API --> AGE
  WRK --> MODV
  API --> LLM
  API --> PAY
  STORE -- webhooks --> API
  PAY -- webhooks --> API
  AGE -- webhooks --> API
  WRK --> MSGV
  WRK --> TIX
```

## 7.2 Modules inside the API

The API is one deployable with strict module boundaries. A module owns its tables; other modules
call its service functions, never its tables directly. Any module can later be extracted into its own
service if load demands it (Stranger Chat matchmaking and the realtime gateway are the likeliest).

| Module | Owns | Phase |
| --- | --- | --- |
| `identity` | users, sessions, credentials, one-time codes, OAuth identities, devices | 1 |
| `age` | age assurance checks and status, provider webhooks | 1 |
| `profiles` | profiles, photos, interests, languages, preferences, privacy settings | 1 |
| `media` | upload, re-encoding, storage adapter, moderation status | 1 |
| `discovery` | candidate selection, scoring, explanations, engagement band, wheel spins | 1 (band, wheel: 2) |
| `matching` | likes, passes, matches, unmatch | 1 |
| `messaging` | conversations, messages, reactions, receipts | 1 |
| `safety` | blocks, reports, moderation actions, appeals, staff access grants | 1 |
| `audit` | append-only audit log | 1 |
| `capabilities` | which integrations are live in this deployment | 1 |
| `connections` | in-app connections, Mutuals, contact matching | 2 |
| `sensitive` | consented ethnicity/skin-tone attributes and preferences (blind-indexed) | 2 |
| `live` | Stranger Chat queue, pairing, LiveKit room tokens, session records | 2 |
| `billing` | plans, subscriptions, entitlements, store and Stripe webhooks | 3 |
| `companion` | AI Best Friend persona, conversations, memory, quotas, crisis protocol | 3 |
| `planner` | outings, options, votes, itineraries, calendar export | 4 |
| `commerce` | businesses, venues, listings, availability, bookings, refunds | 4 |
| `ads` | campaigns, placements, impressions, clicks, conversions, reporting | 4 |
| `notifications` | in-app notifications, push tokens, preferences, quiet hours | 1 |

## 7.3 Key flows

### Sign-up and age assurance

```mermaid
sequenceDiagram
  participant A as App
  participant API
  participant AV as Age vendor
  A->>API: POST /v1/auth/register (email, password, date of birth, accepted terms version)
  API-->>A: 201 session token (status: email unverified, age unverified)
  API->>API: queue verification email (one-time code)
  A->>API: POST /v1/auth/email/verify (code)
  A->>API: POST /v1/age/checks
  API->>AV: create session (no personal data beyond what the vendor needs)
  API-->>A: vendor session URL / SDK token
  A->>AV: user completes facial estimation (or document fallback)
  AV-->>API: webhook: outcome over_18 true/false (signed)
  API->>API: record outcome only (no images), set age_verified_at
  A->>API: GET /v1/me → ageStatus: verified
```

Rules enforced server-side: date of birth under 18 is rejected at registration and nothing else is
stored; an account cannot appear in discovery, send a like, open Stranger Chat or message anyone
until `age_verified_at` is set; a failed vendor check closes the account.

### Discovery, like and match

1. `GET /v1/discovery?mode=compatibility|random` — the discovery module builds the eligible set with
   one SQL query: active, verified, visible, at least one approved photo, not blocked in either
   direction, not already liked or recently passed, within *both* users' age, gender and distance
   preferences, and (Phase 2) within the viewer's discovery range and sensitive-attribute filters.
2. Compatibility mode scores the eligible set (shared interests, languages, intentions, activity
   recency, band proximity from Phase 2) and returns each card with plain-language reasons.
   Random mode shuffles the eligible set uniformly.
3. `POST /v1/likes` writes the like in a transaction; if the other person already liked the viewer
   (and no block exists), a match and its conversation are created in the same transaction, and a
   `match.created` event is published to both users.

### Messaging delivery

```mermaid
sequenceDiagram
  participant S as Sender app
  participant API
  participant PG as PostgreSQL
  participant R as Redis pub/sub
  participant G as Realtime gateway (any instance)
  participant Rc as Recipient app
  S->>API: POST /v1/conversations/:id/messages {clientId, body}
  API->>API: authorise (member, not blocked, match active), rate limit, scan text
  API->>PG: insert message (idempotent on clientId)
  API->>R: publish user:{recipient} message.created
  R->>G: fan-out
  G->>Rc: WSS message.created
  API-->>S: 201 message
  Rc->>API: POST /v1/conversations/:id/read {upTo}
  API->>R: publish user:{sender} conversation.read
```

Typing indicators travel only over WebSocket and are never stored. If the recipient is offline, a
worker sends a push notification after a short delay unless the message has been read.

### Stranger Chat (Phase 2)

1. The app requests `POST /v1/live/queue` with preferences (countries, languages, interests,
   gender preference where offered). The server checks eligibility (verified, liveness passed,
   account age, no active restrictions, within open hours) and rate limits.
2. The matchmaker (a single leader process using Redis sorted sets and locks) pairs compatible
   waiting users, excluding blocked pairs and recent partners.
3. The server creates a LiveKit room and issues each participant a short-lived token with
   publish/subscribe rights for that room only. Media flows through the SFU, so neither side learns
   the other's IP address.
4. Video starts blurred on both sides; each client runs an on-device classifier on incoming frames
   and blurs immediately on detection. A server-side moderation participant samples frames at the
   start of the pairing and periodically, sends them to the moderation API, and can end the room.
5. "Next" ends the room and re-queues. "Like" records a live-like; mutual live-likes create a match
   exactly like discovery likes. Report ends the room, blocks, and opens a report with evidence.

### Media and moderation pipeline

Upload → size/type validation → re-encode with sharp (strip all metadata, cap dimensions) → store
privately → hash (SHA-256 for duplicates, perceptual hash for known-bad matching) → queue
moderation job → automated scan (provider) and hash-list check → `approved`, `rejected` or
`needs_review` (human queue). Only `approved` media is visible to other users. Rejections for
CSEA content trigger the incident runbook, not just deletion.

### Payments and entitlements (Phase 3–4)

- App-store purchases are validated by RevenueCat, which calls our webhook; Stripe Billing does the
  same for web. Both map to rows in `subscriptions`, which drive `entitlements`. Features read
  entitlements only.
- Planner bookings: the server creates a Stripe PaymentIntent on the venue's connected account
  (destination charge or direct charge, decided with counsel), with UNDO's fee as an application
  fee. Confirmation comes only from the Stripe webhook, never from the client.
- Every webhook is verified (signature), stored with its event ID (idempotency) and processed by a
  worker.

### Sponsored placements (Phase 4)

Search runs organic ranking first. The ads module then selects at most one sponsored listing per
results page (two on large screens) for the query's city and category, from active, approved
campaigns with remaining budget, by bid × relevance. The sponsored item is inserted at the top,
rendered with a "Sponsored" label component that cannot be styled away, and organic results keep
their order. Impressions and clicks are counted in Redis and rolled up hourly to PostgreSQL.

## 7.4 Security architecture

This table is the target design for public launch. What the Phase 1 code already does is listed in
the repository README under "What is real today"; in particular, staff currently sign in with
ordinary accounts given a role (by a command-line script or an admin in the console) plus a
time-based authenticator code (RFC 6238, secrets encrypted with a key derived from `APP_SECRET`,
single-use recovery codes, re-checked every 12 hours and on each new session), not SSO; there are
two roles (`moderator`, `admin`), not the six below; and device attestation, disposable-email
blocking and KMS-backed encryption are not built.

| Control | Implementation |
| --- | --- |
| Transport | TLS 1.2+ everywhere; HSTS on web; certificate pinning considered for the app's API host |
| Data at rest | RDS, S3 and Redis encrypted with KMS keys; backups encrypted |
| Application-level encryption | AI conversation content and memory encrypted per user with envelope encryption (data keys from KMS) so a database dump alone does not expose them |
| Sensitive attributes | Stored as keyed blind indexes (HMAC-SHA-256 with a KMS-held key) in a separate table readable only by the discovery role; raw values are never stored |
| Passwords | Argon2id (19 MiB, 2 passes), 12-character minimum, constant-time responses for unknown emails. A breached-password check (k-anonymity range query) is planned before public launch and is not built yet |
| Sessions | 256-bit random tokens; only SHA-256 hashes stored; idle and absolute expiry; revocation on password change, ban and logout-everywhere |
| One-time codes | 6 digits, hashed, 10-minute expiry, 5 attempts, rate limited per address and per IP |
| Authorisation | Every handler checks resource ownership or membership; blocks are enforced in the data access layer |
| Staff access | Separate staff identities via SSO with MFA; roles (`support`, `moderator`, `senior_moderator`, `admin`, `finance`, `ads_reviewer`); no default access to message content; break-glass access tied to a report, time-boxed, approved by a second person and audited |
| Audit | Append-only `audit_log` (database role cannot update or delete); every staff action and security event logged |
| Abuse prevention | Rate limits per IP, account and device; device attestation (App Attest, Play Integrity) on sign-up and Stranger Chat; disposable-email blocking; velocity rules for likes and messages; scam-pattern detection |
| Location privacy | Stored location snapped to a ~1 km grid; distances computed from snapped points and rounded; discovery rate-limited |
| Secrets | AWS Secrets Manager; no secrets in the repo or the app bundle |
| Supply chain | Lockfiles, Dependabot, `npm audit` in CI, pinned base images |
| Testing | Automated tests for authorisation rules; annual penetration test before public launch and after major features |

## 7.5 Data retention (initial proposal — confirm in the DPIA)

| Data | Retention |
| --- | --- |
| Account and profile | Until deletion; deletion completes within 30 days |
| Messages | Until either participant deletes the conversation *and* both have left, or account deletion (the other person's copy is anonymised: "Deleted user") |
| Message media | Same as messages; flagged media kept as evidence for the life of the report + 90 days |
| Age assurance outcome | Outcome and date only, for the life of the account; vendor keeps no images beyond its contract terms |
| Reports and moderation actions | 2 years after closure; bans: minimal identifiers (hashed email, hashed phone, device IDs) for 5 years to prevent ban evasion |
| Stranger Chat | Session metadata 90 days; no recordings; evidence frames only when reported |
| AI conversations | User-controlled; default 12 months rolling; memory until the user deletes it |
| Audit log | 6 years |
| Bookings and payments | 6 years (tax and accounting) |
| Analytics events | 13 months, pseudonymous |

## 7.6 Availability, backup and disaster recovery

- Multi-AZ PostgreSQL with point-in-time recovery: **RPO ≤ 5 minutes**, **RTO ≤ 1 hour** for a
  regional-zone failure.
- Daily snapshots copied to a second region (eu-west-1) for a full-region loss: RPO 24 hours,
  RTO 8 hours at launch, improving with scale.
- Quarterly restore drills into a scratch environment, with the result recorded.
- Stateless API and gateway instances behind the load balancer; WebSocket clients reconnect with
  back-off and resume from the last message ID they saw.
- Graceful degradation: if the moderation API is down, new media waits in `pending` (not
  auto-approved); if age assurance is down, sign-up continues but the account stays invisible; if
  the AI provider is down, AI Best Friend says so.

## 7.7 Observability

Structured JSON logs with request IDs (no message bodies, no passwords, no tokens); metrics for
latency, error rates, queue depth, WebSocket connections, match rate, report rate and moderation
backlog; alerts on the safety metrics, not just the technical ones (for example "moderation queue
older than 30 minutes while Stranger Chat is open").

## 7.8 Environments

`local` (Docker-free: local PostgreSQL and Redis), `ci` (ephemeral database per run), `staging`
(production-like, synthetic data only), `production`. Production data is never copied to lower
environments.
