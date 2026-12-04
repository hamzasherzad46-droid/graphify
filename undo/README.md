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

The app ([`apps/mobile`](apps/mobile)) uses every one of those endpoints:

- **Onboarding**: sign up with date of birth (under-18s refused), email code, age check, profile,
  photos, discovery preferences and optional location, in that order. The app resumes at the next
  unfinished step, and the member screens stay locked until every step is done.
- **Discover**: *For you* and *Random* modes, a "How discovery works" sheet with the server's own
  explanation, the reasons each person is shown, pass and like, and an "It's mutual" moment.
- **Chats**: new matches, conversations with unread counts, real-time messages, typing, read
  receipts, reactions, link warnings, failed-send retry, and a menu to view the profile, unmatch,
  block or report.
- **Safety**: reporting from a profile or a conversation (with block on by default), a blocked list
  with unblock, a safety page with UK emergency numbers, and privacy controls.
- **Account**: edit profile, photos and preferences, download your data, sign out everywhere, and
  delete the account (password confirmed).
- **Staff**: accounts given moderator access see a Moderation screen with the report queue (sorted by
  priority), the copied evidence, warn, suspend and ban with a reason, appeals (restore), and photo
  review.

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
| Development age check (self-declaration plus the registered date of birth) | Highly effective age assurance needs a vendor contract | A certified provider such as Yoti, Persona or Veriff (credentials and contract) |
| Console mail (codes printed to the server log) | No mail provider configured | SMTP or an email API (credentials) |
| Local disk photo storage | No cloud account configured | S3-compatible storage and a CDN (credentials) |
| Photo auto-approval (optional) | Lets one developer test without a moderator | Human moderation and an image-moderation vendor |
| In-process realtime and rate limits when `REDIS_URL` is unset | Single-machine development | Redis (already supported; set `REDIS_URL`) |

### Not built yet

Phone and Sign in with Apple/Google, push notifications, image and voice messages, the Discovery
Wheel, Stranger Chat, Mutuals, private discovery ranges, sensitive-attribute preferences, AI Best
Friend, Premium, the Planner and bookings, the business dashboard and sponsored placements, and a
dedicated web moderation console with staff sign-in protection (staff use the app's Moderation
screen for now). These are planned in [docs/10-roadmap.md](docs/10-roadmap.md); several need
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

### The app

With the API running:

```bash
npm run mobile:web                           # opens the app in a browser at http://localhost:8081
npm run mobile                               # Expo dev server: press i (iOS simulator) or a (Android emulator),
                                             # or scan the QR code with a development build
```

The app finds the API at `http://localhost:4000` on the web and at port 4000 on the same machine as
the Expo dev server on a phone or emulator. Set `EXPO_PUBLIC_API_URL` to point it somewhere else.
In development, verification codes are printed in the API's log. On phones the session token is kept
in the Keychain or Keystore (`expo-secure-store`); on the web it is kept in `localStorage`, which is
fine for development but should become an `HttpOnly` cookie before a public web launch.

Give an account moderator access (it must already exist and have a verified email):

```bash
npm run staff:create -w @undo/api -- you@example.com moderator
```

### Tests

```bash
npm test                                      # shared package and API
TEST_REDIS_URL=redis://127.0.0.1:6379 npm test -w @undo/api   # also runs the Redis tests
npm run typecheck                             # shared, API and app
```

API tests create and drop their own temporary databases. They connect to
`postgres://postgres@127.0.0.1:5432/postgres` unless `TEST_DATABASE_URL` is set.
