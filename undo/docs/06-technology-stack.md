# 6. Technology stack

## 6.1 Recommendation

| Layer | Choice | Why | Alternatives considered |
| --- | --- | --- | --- |
| Mobile and web client | **React Native with Expo** (SDK 58), TypeScript, Expo Router | One codebase for iOS, Android and web; over-the-air updates for JS fixes; mature native modules for camera, notifications, secure storage, calendar, purchases and WebRTC; large UK hiring pool | Flutter (excellent animation, but Dart splits the codebase from the TypeScript backend); fully native Swift + Kotlin (best fidelity, ~2× the cost) |
| Animation | **React Native Reanimated** + Gesture Handler | Wheel physics and gestures run on the UI thread at 60/120 fps, unaffected by JS work | Skia for custom rendering if the wheel art needs it |
| Admin and business consoles | **Next.js** (React, TypeScript) | Desktop-first data tables and dashboards; server-side rendering behind SSO | Retool (fast, but staff access to user data must be tightly controlled and audited in our code) |
| API | **Node.js 22 LTS + Fastify 5**, TypeScript, a **modular monolith** | Shared types and validation with the client; Fastify is fast and has first-class WebSocket, multipart and rate-limit plugins; a monolith with clear module boundaries is cheaper to run and change than microservices at this stage | NestJS (more structure, more ceremony); Go (faster, but splits the language); Elixir/Phoenix (superb realtime, small UK hiring pool) |
| Validation and contracts | **Zod** schemas in a shared package | The same schema validates the request on the server and the form on the client | OpenAPI-first codegen (add later for partners) |
| Database | **PostgreSQL** (16 or later), plain SQL migrations | Relational integrity for matches, bookings and money; strong JSON support; extensions for geo (PostGIS), vectors (pgvector) and case-insensitive text | MySQL; DynamoDB (poor fit for relational queries) |
| Cache, rate limits, presence, queues | **Redis-compatible** (Valkey / ElastiCache) | Pub/sub for realtime fan-out across instances; sorted sets for the Stranger Chat queue; job queues | NATS for pub/sub at larger scale |
| Background jobs | **BullMQ** on Redis | Image processing, moderation calls, emails, push, webhooks, purges | SQS + Lambda |
| Realtime | **WebSockets** on the API (Fastify WebSocket) with Redis pub/sub | Messaging, typing, read receipts, match events, Stranger Chat signalling; owning it avoids per-message vendor costs | Managed chat (Stream, Sendbird): faster start, high per-MAU cost and weaker control over moderation |
| Live video | **LiveKit** (Cloud first, self-host later) | Open-source SFU: media relayed so IP addresses are never exposed between strangers; React Native SDK; server SDK for tokens and moderation bots | Twilio Video (discontinued then reversed — vendor risk); peer-to-peer WebRTC (leaks IPs, hard to moderate) |
| Object storage and CDN | **Amazon S3 (London) + CloudFront**, or Cloudflare R2 (no egress fees) | Signed URLs, lifecycle rules, server-side encryption with KMS | — |
| Image processing | **sharp** (libvips) | Re-encodes uploads, strips EXIF (including GPS), resizes | — |
| Authentication | Our own session service on proven primitives: **Argon2id** passwords, opaque random session tokens stored as SHA-256 hashes, email and SMS one-time codes, Sign in with Apple and Google via ID-token verification | No per-MAU fees; full control of age-gating and ban logic; small, auditable surface | Auth0 / Clerk / Cognito (faster, but per-MAU cost and harder custom flows); Supabase Auth |
| Age assurance | Vendor behind an interface (Yoti / Persona / Veriff…) | Ofcom HEAA methods require a specialist | — |
| Subscriptions | **RevenueCat** + StoreKit 2 / Play Billing; **Stripe Billing** on web | Receipt validation, renewals and refunds across stores, mapped to our entitlements | Direct store server APIs (more work) |
| Marketplace payments | **Stripe Connect** (Express accounts) | Venue onboarding, KYC, payouts and refunds handled by a regulated provider | Adyen for Platforms (enterprise) |
| AI | **Anthropic Claude API** (official TypeScript SDK) | Strong conversational quality and safety behaviour; prompt caching cuts cost of long system prompts | — |
| Moderation | Hive or Amazon Rekognition for images and frames; hash matching via IWF / PhotoDNA / Thorn Safer; on-device classifier for live video | Layered: on-device (instant), API (accurate), hashes (known content), humans (judgement) | — |
| Notifications | Expo push service → APNs / FCM; Amazon SES or Postmark for email; Twilio Verify for SMS codes | Standard, cheap | OneSignal |
| Analytics | **PostHog** (EU cloud or self-hosted), consent-gated | Product analytics and feature flags; no ad-tech SDKs | Amplitude, Mixpanel |
| Errors and tracing | Sentry; OpenTelemetry to CloudWatch or Grafana | — | Datadog (expensive) |
| Infrastructure | **AWS eu-west-2 (London)**, Terraform, ECS Fargate, RDS, ElastiCache, S3, CloudFront, WAF, KMS, Secrets Manager | UK data residency for the core data; managed services reduce ops load | Fly.io / Render (cheaper to start, less control); GCP London |
| CI/CD | GitHub Actions; Expo EAS Build and Submit | — | — |
| Testing | Vitest (unit and API integration against a real PostgreSQL), Playwright (web end-to-end), Maestro (native end-to-end, later) | — | Jest, Detox |

## 6.2 Repository layout (this repo)

```
undo/
  apps/
    api/        Fastify API, realtime gateway, migrations, workers
    mobile/     Expo app (iOS, Android, web)
  packages/
    shared/     Zod schemas, API types, constants, design tokens
  brand/        Logo, icon, palette, typography
  docs/         This planning pack
```

The admin console and business dashboard (Next.js) are added as `apps/console` when Phase 1's
moderation workload needs more than the API's admin endpoints.

## 6.3 Principles the stack is chosen to support

- **One language end to end** (TypeScript): shared contracts remove a whole class of client/server
  mismatch bugs, and any engineer can work across the stack.
- **Managed where it is undifferentiated, owned where it is the product.** We buy video transport,
  payments, age checks and model inference. We own discovery, matching, messaging, safety tooling,
  entitlements and the Planner, because those are UNDO.
- **Interfaces at every vendor boundary** (`AgeAssuranceProvider`, `ModerationProvider`, `Mailer`,
  `MediaStorage`, `PubSub`), so switching vendor is a contained change and tests run without
  credentials.
- **Production refuses to start with development stand-ins.** The development mail transport,
  development age check and local media storage are rejected at boot when `NODE_ENV=production`.
