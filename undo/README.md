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

Read the planning pack in order, starting with [docs/01-product-analysis.md](docs/01-product-analysis.md).
Items marked **Decision needed** in the docs are choices for the founders, not engineering defaults.

## What is real today

Phase 1 of the backend is implemented and tested end to end against PostgreSQL and Redis:

- **Accounts**: email and password registration (Argon2id), 6-digit email verification codes,
  sign-in, sign-out, sign-out everywhere, password reset. People under 18 are refused at
  registration and the database rejects any date of birth under 18.
- **Age check gate**: no member feature works until the age check is passed.
- **Profiles**: name, bio (no links), gender, intent (dating, friendship or both), relationship goal,
  languages, interests, country and town, optional location snapped to a ~1 km grid, visibility
  toggle, privacy settings (distance, read receipts, typing, active status).
- **Photos**: up to six; decoded and re-encoded so EXIF and GPS data are removed; duplicates and tiny
  images refused; served only through signed, expiring links; manual moderation queue.
- **Discovery**: two modes. *Compatibility* ranks people by shared interests, languages, goals,
  distance and recent activity and says why each person is shown. *Random* is genuinely random among
  people who pass both people's filters. Filters apply in both directions (gender, age, distance,
  intent), and blocks, passes and existing matches are excluded.
- **Matching**: a match needs two likes; simultaneous likes create exactly one match. Unmatching
  removes the conversation for both people.
- **Messaging**: real-time over WebSocket; reactions, read receipts and typing indicators that are
  shared only when both people allow them; links flagged; retries never duplicate messages.
- **Safety**: block, report (12 categories, with priority), evidence copied at report time so it
  survives unmatch and account deletion, staff alerted by email for the most serious categories,
  moderator API for reports and photos, warn, suspend, ban and unban, re-registration blocked for
  banned emails, append-only audit log.
- **Your data**: full JSON export, and immediate account deletion with photo files removed.
- **Capabilities**: `GET /v1/capabilities` tells the app which features this deployment really
  supports, so it never shows a button for something that does not work.

### Development stand-ins (the server refuses to start in production with any of them)

| Stand-in | Why | What production needs |
| --- | --- | --- |
| Development age check (self-declaration plus the registered date of birth) | Highly effective age assurance needs a vendor contract | A certified provider such as Yoti, Persona or Veriff (credentials and contract) |
| Console mail (codes printed to the server log) | No mail provider configured | SMTP or an email API (credentials) |
| Local disk photo storage | No cloud account configured | S3-compatible storage and a CDN (credentials) |
| Photo auto-approval (optional) | Lets one developer test without a moderator | Human moderation and an image-moderation vendor |
| In-process realtime and rate limits when `REDIS_URL` is unset | Single-machine development | Redis (already supported; set `REDIS_URL`) |

### Not built yet

Phone and Sign in with Apple/Google, push notifications, image and voice messages, the Discovery
Wheel, Stranger Chat, Mutuals, private discovery ranges, sensitive-attribute preferences, AI Best
Friend, Premium, the Planner and bookings, the business dashboard and sponsored placements, and a
web moderation console. These are planned in [docs/10-roadmap.md](docs/10-roadmap.md); several need
commercial agreements listed in [docs/05-partnerships.md](docs/05-partnerships.md). The capabilities
endpoint reports all of them as `false`.

## Running it locally

Requirements: Node.js 22+, PostgreSQL 14+, and optionally Redis 7+.

```bash
npm install
cp apps/api/.env.example apps/api/.env      # then set APP_SECRET and DATABASE_URL
createdb undo
npm run api:migrate
npm run api:dev                              # http://localhost:4000
```

Optional demo data (24 clearly labelled demo accounts with abstract artwork, near central London):

```bash
npm run seed:dev -w @undo/api
# make half of them like your own account so you can try matching:
npm run seed:dev -w @undo/api -- --like you@example.com
```

Give an account moderator access (it must already exist and have a verified email):

```bash
npm run staff:create -w @undo/api -- you@example.com moderator
```

### Tests

```bash
npm test                                      # shared package and API
TEST_REDIS_URL=redis://127.0.0.1:6379 npm test -w @undo/api   # also runs the Redis tests
npm run typecheck
```

API tests create and drop their own temporary databases. They connect to
`postgres://postgres@127.0.0.1:5432/postgres` unless `TEST_DATABASE_URL` is set.
