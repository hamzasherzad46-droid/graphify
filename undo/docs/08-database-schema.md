# 8. Database schema

PostgreSQL. The **Phase 1 schema is implemented** and the migration file is authoritative:
[`apps/api/migrations/0001_init.sql`](../apps/api/migrations/0001_init.sql). This document summarises
it and specifies the tables for Phases 2–4, which are added by later migrations when those phases
are built.

Conventions: `uuid` primary keys (`gen_random_uuid()`), `timestamptz` everywhere, money as integer
minor units (`*_minor`) plus an ISO 4217 `currency`, enums for closed sets, `on delete cascade` where
a row has no meaning without its parent and `on delete set null` where a record must outlive a
deleted user (reports, moderation actions, message authorship).

## 8.1 Phase 1 (implemented)

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ one_time_codes : has
  users ||--o{ age_checks : has
  users ||--|| profiles : has
  users ||--o{ photos : uploads
  users ||--|| discovery_preferences : sets
  users ||--|| privacy_settings : sets
  users ||--o{ swipes : makes
  users ||--o{ matches : "is in"
  matches ||--|| conversations : opens
  conversations ||--o{ conversation_members : has
  conversations ||--o{ messages : contains
  messages ||--o{ message_reactions : has
  users ||--o{ blocks : makes
  users ||--o{ reports : files
  reports ||--o{ moderation_actions : "resolved by"
  users ||--o| staff_members : "may be"
```

| Table | Purpose | Notes |
| --- | --- | --- |
| `users` | Account, credentials, date of birth, status, age-verification time | `email` is `citext` (case-insensitive unique); password is an Argon2id hash; `age_verified_at` gates every social feature |
| `sessions` | Opaque session tokens | Only the SHA-256 of the token is stored; idle and absolute expiry; `revoked_at` |
| `one_time_codes` | Email verification and password reset codes | Code stored as a keyed hash; expiry; attempt counter |
| `age_checks` | Age assurance attempts and outcomes | Outcome only — no images, no document data |
| `profiles` | Public profile | Display name, bio, gender, `intents` (one or more of relationship / casual / friends, migration 0015), languages, interests (catalogue slugs), country, city, **snapped** coordinates, visibility |
| `profile_prompts` | Prompt answers on a profile | Up to 3 per profile (`position` 0–2); `prompt_id` from the fixed list in `packages/shared` (`PROFILE_PROMPTS`, which only grows); answer 1–200 characters, no links (checked by the API); copied into report evidence |
| `profile_songs` | Soundtrack on a profile (migration 0018) | Up to 6 per profile (`position` 0–5); Apple's `track_id` and `artist_id`, title, artist, album, genre, and three https links (cover art, Apple's preview clip, Apple Music page) that the API checks are Apple's; no audio stored; one row per song per profile; copied into report evidence as "Title by Artist" |
| `spark_rounds` | Spark questions for a match (migration 0019) | Up to 12 per match (`number` 1–12, unique per match); `level` light / medium / deep, `kind` choice / open, the question (1–300 characters) and, for a choice, exactly two options; the model that wrote it; `revealed_at` once both have answered; deleted with the match |
| `spark_answers` | Each person's private Spark answer (migration 0019) | One per person per round: `choice` 0 or 1 and/or a comment of up to 300 characters (at least one); editable until both have answered, then fixed; shown to the other person only after `revealed_at`; revealed answers are copied into report evidence; deleted with the match or the account |
| `spark_date_ideas` | The date idea Spark suggested for a match (migration 0019) | One per match: title, idea, why, the model; replaced by **Another idea**; deleted with the match |
| `profile_coach_reviews` | The latest Profile Coach review (migration 0019) | One per person: what they wrote about themselves, the ids of the photos reviewed (so feedback stays attached to the right photo after reordering), the review (scores, feedback, order, bios, prompt suggestions) as JSON, the model; seen only by its owner; in the data export; deleted on request or with the account |
| `photos` | Profile photos | Re-encoded, metadata-free; `moderation_status` (`pending` / `approved` / `rejected`); only `approved` photos are shown to others; max 6 |
| `discovery_preferences` | Who the user wants to see | Genders sought, age range (18+), max distance |
| `privacy_settings` | Privacy controls | Show distance, read receipts, typing indicators, active status, mutuals visibility, `voice_messages` (`off` / `on` / `voice_first`, migration 0017 turned the old true/false into on/off) |
| `swipes` | Likes, passes and unmatches | One row per (actor, target); passes expire from discovery after 30 days; `unmatched` never expires |
| `matches` | Mutual likes | Stored as an ordered pair (`user_low < user_high`) so a pair can only match once |
| `conversations`, `conversation_members` | One conversation per match | `last_read_message_id` per member drives unread counts and read receipts |
| `messages` | Text messages | `bigint` identity for cursor pagination; idempotent on (`conversation_id`, `sender_id`, `client_id`); `sender_id` set null if the sender deletes their account |
| `message_reactions` | One reaction per user per message | Fixed emoji set |
| `blocks` | Blocks in one direction, enforced in both | Blocking removes any match and conversation |
| `reports` | User reports | Evidence (recent messages, profile snapshot) is **copied into the report** before any unmatch or block cascade deletes the conversation |
| `moderation_actions` | Staff decisions | Warn, suspend, ban, unban, photo approval/rejection, report dismissal; reason required |
| `staff_members` | Staff roles | `moderator`, `admin`; the first admin is created by a CLI command, after which admins grant and remove access in the console (audited) |
| `staff_two_step`, `staff_recovery_codes` | Staff authenticator sign-in (migration 0007) | TOTP secret encrypted with AES-256-GCM, `last_used_step` stops a code being used twice; recovery codes stored only as keyed hashes, each usable once. `sessions.staff_verified_at` records when a session last passed the check (valid 12 hours) |
| `banned_identifiers` | Prevent ban evasion | Keyed hash of normalised email (and phone, when phone sign-up exists) |
| `audit_log` | Append-only record of security and staff events | A trigger rejects `UPDATE` and `DELETE` |
| `schema_migrations` | Applied migrations | Managed by the migration runner |

## 8.2 Phase 2 — signature features

```sql
-- Engagement band (private discovery range), see docs/01 §1.2
-- As built (migration 0005): likes are compared with the likes the same people would be expected
-- to give (each decider's own like rate), which weights likes by selectivity. The exploration
-- window is the first 14 days after the profile was created, so it needs no column.
create table discovery_stats (
  user_id         uuid primary key references users(id) on delete cascade,
  impressions     integer not null default 0,   -- people who liked or passed, last 90 days
  likes           integer not null default 0,
  expected_likes  real    not null default 0,   -- sum of those people's own like rates
  score           real,                         -- smoothed likes / expected likes; null = too little history
  band            smallint not null default 5 check (band between 1 and 10),
  updated_at      timestamptz not null default now()
);
-- Also added: discovery_preferences.shared_language_only. (.relationship_goals was added here and
-- removed in 0015, when profiles.intent and .relationship_goal became profiles.intents.)

-- Wheel
create table wheel_spins (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references users(id) on delete cascade,
  mode             text not null check (mode in ('compatibility','random')),
  result_user_id   uuid references users(id) on delete set null,
  reasons          jsonb not null default '[]',
  allowance_source text not null check (allowance_source in ('daily_free','premium')),
  created_at       timestamptz not null default now()
);
create index wheel_spins_user_day on wheel_spins (user_id, created_at desc);

-- Mutuals
create type connection_status as enum ('pending','accepted');
create table connections (
  user_low     uuid not null references users(id) on delete cascade,
  user_high    uuid not null references users(id) on delete cascade,
  requested_by uuid not null references users(id) on delete cascade,
  status       connection_status not null default 'pending',
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  primary key (user_low, user_high),
  check (user_low < user_high)
);
alter table privacy_settings
  add column mutuals_visibility text not null default 'connections'
    check (mutuals_visibility in ('connections','off')),
  add column discoverable_by_phone boolean not null default false;
create table contact_matches (          -- only matches are stored, never uploaded numbers
  user_id         uuid not null references users(id) on delete cascade,
  matched_user_id uuid not null references users(id) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (user_id, matched_user_id)
);

-- Consent records (UK GDPR Art. 7(1): be able to demonstrate consent)
create table consents (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references users(id) on delete cascade,
  purpose        text not null,         -- 'sensitive_attributes', 'contact_discovery', 'marketing', ...
  policy_version text not null,
  granted_at     timestamptz not null default now(),
  withdrawn_at   timestamptz
);

-- Sensitive attributes: keyed blind indexes only (HMAC-SHA-256, key in KMS); raw values never stored.
-- Readable only by the discovery database role.
create table sensitive_attributes (
  user_id      uuid primary key references users(id) on delete cascade,
  consent_id   uuid not null references consents(id),
  ethnicity    bytea[] not null default '{}',
  skin_tone    bytea,
  updated_at   timestamptz not null default now()
);
create table sensitive_preferences (
  user_id      uuid primary key references users(id) on delete cascade,
  consent_id   uuid not null references consents(id),
  ethnicity    bytea[] not null default '{}',   -- empty = no preference
  skin_tone    bytea[] not null default '{}',
  updated_at   timestamptz not null default now()
);

-- Stranger Chat (no recordings)
create table live_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_a      uuid references users(id) on delete set null,
  user_b      uuid references users(id) on delete set null,
  room_name   text not null unique,
  started_at  timestamptz not null default now(),
  ended_at    timestamptz,
  end_reason  text,                      -- 'next','left','reported','moderation','timeout'
  a_liked     boolean not null default false,
  b_liked     boolean not null default false,
  match_id    uuid references matches(id) on delete set null
);

-- Message media. As built for images (migration 0006): messages.kind ('text' or 'image', an image
-- has an empty body) and message_images(message_id, conversation_id, sender_id, storage_key,
-- preview_key, width, height, sha256, moderation_status, rejection_reason, reviewed_at). A trigger
-- queues both files in media_deletions whenever a row is deleted (the cascades from unmatch, block
-- and account deletion), and the server deletes them from storage. moderation_actions gained
-- message_id and the approve_chat_photo / reject_chat_photo actions. Voice (migration 0008):
-- messages.kind 'voice' with an empty body and message_voice(message_id, conversation_id,
-- sender_id, storage_key, duration_ms, peaks smallint[], sha256), with the same deletion trigger;
-- privacy_settings.voice_messages lets a member turn them off (since 0017: 'off', 'on' or
-- 'voice_first', where a new match can only send a 5–60 s voice note until the member replies). The general table below is still
-- the plan for video, and for perceptual hashes once a hash-matching vendor exists.
create table media (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid references users(id) on delete cascade,
  kind              text not null check (kind in ('image','voice','video')),
  storage_key       text not null,
  mime_type         text not null,
  bytes             integer not null,
  width             integer, height integer, duration_ms integer,
  sha256            bytea not null,
  perceptual_hash   bytea,
  moderation_status text not null default 'pending',
  created_at        timestamptz not null default now()
);
alter table messages add column media_id uuid references media(id) on delete set null;
```

## 8.3 Phase 3 — intelligence and Premium

```sql
-- Premium as built (migration 0012): no plans table, because prices live in Stripe and are read
-- from it (STRIPE_PRICES lists which); no entitlements table, because whether someone has Premium is
-- worked out on each request from `subscriptions` (Stripe's own status text, period end, cancel at
-- period end, cancel_at, ended_at) and `premium_grants` (time given by an admin, with reason,
-- expiry and removal). `billing_customers` links a person to their Stripe customer. Migration
-- 0013 adds `tier` ('plus' = UNDO+, 'undux' = UNDUX) to `subscriptions` (from the `undo_tier`
-- label on the Stripe product) and to `premium_grants`; the highest tier someone has wins.
-- `webhook_events` keeps only the provider, event id and type (no payload) so a repeat is
-- recognised. All of these are deleted with the account (after live subscriptions are cancelled).
-- The design below is the original plan, kept for the store purchases still to come.
create table plans (
  code          text primary key,               -- 'premium_1m', 'premium_3m', ...
  name          text not null,
  interval      text not null check (interval in ('week','month','quarter','half_year','year')),
  price_minor   integer not null,
  currency      char(3) not null,
  entitlements  text[] not null,                -- 'discovery_range', 'extra_spins', 'advanced_filters', 'ai_plus'
  active        boolean not null default true
);
create table subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references users(id) on delete cascade,
  plan_code              text not null references plans(code),
  store                  text not null check (store in ('app_store','play_store','stripe')),
  store_subscription_ref text not null,
  status                 text not null check (status in ('active','in_grace','paused','cancelled','expired')),
  current_period_end     timestamptz not null,
  will_renew             boolean not null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (store, store_subscription_ref)
);
create table entitlements (
  user_id     uuid not null references users(id) on delete cascade,
  key         text not null,
  source      text not null,                    -- 'subscription', 'promotion', 'staff_grant'
  source_ref  text not null,
  expires_at  timestamptz,
  primary key (user_id, key, source, source_ref)
);
create table webhook_events (
  provider     text not null,
  event_id     text not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  payload      jsonb not null,
  primary key (provider, event_id)
);

-- AI Best Friend (content encrypted at application level with per-user data keys)
-- As built (migration 0011): message ids are uuids with a separate `seq` for order; replies have a
-- status (pending while written, failed if they couldn't be); `flags` are 'crisis',
-- 'break_reminder' and 'refused'; `client_id` makes a repeated send safe; memories record whether
-- the AI noted them or the person added them; settings record when the person confirmed it is an
-- AI (`disclosed_at`) and have no defaults (the app sends every choice).
create table companion_settings (
  user_id         uuid primary key references users(id) on delete cascade,
  nickname        text not null default 'Best Friend',
  tone            text not null default 'balanced' check (tone in ('playful','balanced','calm','direct')),
  humour          smallint not null default 3 check (humour between 0 and 5),
  memory_enabled  boolean not null default true,
  updated_at      timestamptz not null default now()
);
create table companion_messages (
  id              bigint generated always as identity primary key,
  user_id         uuid not null references users(id) on delete cascade,
  role            text not null check (role in ('user','assistant')),
  ciphertext      bytea not null,
  key_id          text not null,
  safety_flags    text[] not null default '{}',   -- e.g. 'crisis_signposted'
  model           text,
  tokens_in       integer, tokens_out integer,
  created_at      timestamptz not null default now()
);
create table companion_memories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  ciphertext  bytea not null,
  key_id      text not null,
  created_at  timestamptz not null default now()
);
create table companion_usage (
  user_id     uuid not null references users(id) on delete cascade,
  day         date not null,
  messages    integer not null default 0,
  tokens_in   integer not null default 0,
  tokens_out  integer not null default 0,
  primary key (user_id, day)
);

-- Push and in-app notifications.
-- Built so far (migration 0010, web push): push_subscriptions (the browser's push service address
-- and keys, tied to the signed-in session, so signing out stops it), notification_settings (one row:
-- messages, matches, plans, previews) and realtime_presence (which app windows are on screen, so
-- nothing is sent while one is). Native push tokens and per-kind email wait for the store builds.
create table push_tokens (
  token        text primary key,
  user_id      uuid not null references users(id) on delete cascade,
  platform     text not null check (platform in ('ios','android','web')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create table notification_preferences (
  user_id  uuid not null references users(id) on delete cascade,
  kind     text not null,
  push     boolean not null default true,
  email    boolean not null default false,
  primary key (user_id, kind)
);
```

## 8.3a Dating section: meeting in person (implemented)

Migration [`0020_meet_in_person.sql`](../apps/api/migrations/0020_meet_in_person.sql) is
authoritative. Summary:

| Table or column | What it holds | Kept until |
| --- | --- | --- |
| `matches.origin` | `swipe`, `matchmaker`, `blind_date` or `right_now` | The match |
| `privacy_settings.allow_intros` | "Friends can introduce me" (default on) | The account |
| `intros` | The friend, the two people (low/high), the note, each person's answer and when, optional blind date details (start, vibe, area), the match it made, expiry | Matched: with the match. Otherwise 30 days after expiry, except an intro someone said no to, kept 90 days from when it was made so they aren't asked again |
| `meetups` | One per blind date or Right Now match: start, vibe, meeting area and midpoint, the suggested venue (name, kind, address, map link) and search status, each person's reveal time | The match |
| `blind_pool` | One entry per person waiting: time window, vibe, area and point | Matched, left, or 2 hours before the window ends |
| `right_now` | Intent, start and end (at most 4 hours), point snapped to the 0.01° grid | Its end |
| `right_now_requests` | Who asked whom, for what, and the answer (a decline is shown only to the person who declined) | An hour after it expires |
| `trusted_contacts` | One per member: name and email | Removed, or the account |
| `safety_checkins` | The contact at the time, a copy of what was shared (first name and age of the other person, what, when, where), the check-in time, status, Check on me and alert times, and a SHA-256 hash of the link's token (never the token) | 7 days after the link expires (a day after the check-in time) |
| `event_going` | Provider and event id, name and date, and whether the member shows themselves | The day after the event |
| `external_cache` | Short-lived copies of OpenStreetMap and Ticketmaster answers (no member data) | 15 minutes (events), 7 days (venues), 30 days (areas) |
| `group_plans` | Host, title, start, area label and point, exact address, cap, vibe, audience, status | 7 days after the start |
| `group_plan_members` | Requests and members: status (host, requested, approved, declined, left, removed), note, last read message | The plan |
| `group_messages` | Group chat messages (text, link flag) | The plan |

Everything that belongs to a member is in their data export and goes with the account.

## 8.4 Phase 4 — Planner, commerce and advertising

**Built so far (migration 0009, Planner Lite):** a smaller version of `outings`, `outing_options`
and `outing_votes` for plans between the two people in a match. `outings` has `match_id`
(references `matches`, on delete cascade, so a plan ends with the match), `creator_id`, `title`,
`status` (`planning`, `confirmed`, `cancelled`; "past" is worked out from the chosen idea's time),
`chosen_option_id`, `confirmed_at`, `cancelled_at` and `updated_at`. `outing_options` holds each
idea as free text (`title`, optional `place`) with `starts_at` and `proposed_by`; there are no
listings or slots yet. `outing_votes.value` is `-1` or `1` (no vote is no row). There is no
`outing_members` table while plans are only for a matched pair: the match says who is in it. The
tables below are the Phase 4 plan, which will add members, listings and bookings.

```sql
create table businesses (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  company_number     text,                      -- Companies House, where applicable
  vat_number         text,
  status             text not null default 'pending' check (status in ('pending','approved','suspended')),
  stripe_account_id  text unique,
  created_at         timestamptz not null default now()
);
create table business_members (
  business_id uuid not null references businesses(id) on delete cascade,
  user_id     uuid not null references users(id) on delete cascade,
  role        text not null check (role in ('owner','manager','staff')),
  primary key (business_id, user_id)
);
create table venues (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid references businesses(id) on delete set null,
  source        text not null check (source in ('dashboard','ticketmaster','showtimes','places')),
  external_id   text,
  name          text not null,
  category      text not null,                 -- 'cinema','bowling','restaurant',...
  description   text not null default '',
  address_line  text not null, city text not null, postcode text, country_code char(2) not null,
  lat           double precision, lng double precision,
  website       text, phone text,
  attribution   text,                          -- required credit for imported data
  status        text not null default 'active',
  created_at    timestamptz not null default now(),
  unique (source, external_id)
);
create table listings (
  id                   uuid primary key default gen_random_uuid(),
  venue_id             uuid not null references venues(id) on delete cascade,
  title                text not null,
  category             text not null,
  description          text not null default '',
  booking_mode         text not null check (booking_mode in ('direct','redirect','plan_only')),
  external_url         text,                   -- redirect target; required when booking_mode = 'redirect'
  price_from_minor     integer, currency char(3),
  cancellation_policy  jsonb not null default '{}',
  status               text not null default 'draft' check (status in ('draft','published','archived')),
  created_at           timestamptz not null default now()
);
create table listing_slots (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references listings(id) on delete cascade,
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  capacity     integer not null check (capacity >= 0),
  booked       integer not null default 0 check (booked <= capacity),
  price_minor  integer not null,
  currency     char(3) not null
);
create table outings (
  id                uuid primary key default gen_random_uuid(),
  creator_id        uuid references users(id) on delete set null,
  title             text not null,
  status            text not null default 'planning' check (status in ('planning','confirmed','cancelled','completed')),
  chosen_option_id  uuid,
  created_at        timestamptz not null default now()
);
create table outing_members (
  outing_id  uuid not null references outings(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  role       text not null check (role in ('organiser','guest')),
  rsvp       text not null default 'invited' check (rsvp in ('invited','going','maybe','declined')),
  primary key (outing_id, user_id)
);
create table outing_options (
  id                  uuid primary key default gen_random_uuid(),
  outing_id           uuid not null references outings(id) on delete cascade,
  listing_id          uuid references listings(id) on delete set null,
  slot_id             uuid references listing_slots(id) on delete set null,
  custom_title        text, custom_location text,
  proposed_starts_at  timestamptz,
  proposed_by         uuid references users(id) on delete set null,
  created_at          timestamptz not null default now()
);
create table outing_votes (
  option_id  uuid not null references outing_options(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  value      smallint not null check (value in (-1, 0, 1)),
  primary key (option_id, user_id)
);
create table bookings (
  id                        uuid primary key default gen_random_uuid(),
  outing_id                 uuid references outings(id) on delete set null,
  purchaser_id              uuid references users(id) on delete set null,
  listing_id                uuid not null references listings(id),
  slot_id                   uuid references listing_slots(id),
  quantity                  integer not null check (quantity > 0),
  unit_price_minor          integer not null,
  fees_minor                integer not null default 0,   -- shown in the headline price (no drip pricing)
  total_minor               integer not null,
  currency                  char(3) not null,
  status                    text not null check (status in ('pending_payment','confirmed','cancelled','refunded','partially_refunded','failed')),
  stripe_payment_intent_id  text unique,
  policy_snapshot           jsonb not null,               -- cancellation terms at time of purchase
  created_at                timestamptz not null default now(),
  confirmed_at              timestamptz,
  cancelled_at              timestamptz
);
create table refunds (
  id                uuid primary key default gen_random_uuid(),
  booking_id        uuid not null references bookings(id),
  amount_minor      integer not null check (amount_minor > 0),
  reason            text not null,
  status            text not null check (status in ('pending','succeeded','failed')),
  stripe_refund_id  text unique,
  created_at        timestamptz not null default now()
);
create table outbound_clicks (                 -- redirect bookings and affiliate attribution
  id          bigint generated always as identity primary key,
  user_id     uuid references users(id) on delete set null,
  listing_id  uuid not null references listings(id) on delete cascade,
  provider    text not null,
  created_at  timestamptz not null default now()
);
create table campaigns (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references businesses(id) on delete cascade,
  name           text not null,
  status         text not null default 'draft' check (status in ('draft','in_review','active','paused','completed','rejected')),
  pricing_model  text not null check (pricing_model in ('cpc','cpm','flat')),
  bid_minor      integer not null,
  budget_minor   integer not null,
  spent_minor    integer not null default 0,
  currency       char(3) not null,
  targeting      jsonb not null default '{}',  -- cities and categories only; no personal or sensitive targeting
  starts_at      timestamptz not null,
  ends_at        timestamptz,
  reviewed_by    uuid references users(id) on delete set null,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);
create table campaign_listings (
  campaign_id uuid not null references campaigns(id) on delete cascade,
  listing_id  uuid not null references listings(id) on delete cascade,
  primary key (campaign_id, listing_id)
);
create table ad_stats_daily (
  campaign_id  uuid not null references campaigns(id) on delete cascade,
  day          date not null,
  placement    text not null,
  impressions  integer not null default 0,
  clicks       integer not null default 0,
  bookings     integer not null default 0,
  spend_minor  integer not null default 0,
  primary key (campaign_id, day, placement)
);
```

## 8.5 Indexing and scale notes

- Discovery reads `profiles` by snapped coordinates; a btree on `(lat_snapped, lng_snapped)` serves
  the bounding-box prefilter at launch scale. Switch to PostGIS `geography` + GiST when profiles
  exceed ~1 million.
- `messages (conversation_id, id desc)` serves both history pagination and "last message".
- `swipes` has a partial index on `(target_id) where action = 'like'` for the reciprocity check.
- Partition `messages` by month and `audit_log` by year once they pass ~100 million rows.
- Analytics events never go to PostgreSQL; they go to PostHog.
