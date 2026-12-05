-- Phase 2, M8: more discovery preferences, the private discovery range, and consented
-- ethnicity and skin-tone filters. Design: docs/01-product-analysis.md ("Premium discovery tiers",
-- "Ethnicity and skin-tone preferences"); gates: docs/10-roadmap.md §10.5.

-- Optional preferences. Both apply both ways, like the Phase 1 filters.
alter table discovery_preferences
  add column shared_language_only boolean not null default false,
  add column relationship_goals text[] not null default '{}'
    check (relationship_goals <@ array['long_term', 'short_term', 'open', 'figuring_out']::text[]);

-- Private discovery range. A band from 1 to 10 per person, recalculated from the last 90 days of
-- likes and passes. Never shown to other people or as a number in the product; included in the
-- data export. Nobody without a row (or without enough history) is in the middle band, 5.
create table discovery_stats (
  user_id         uuid primary key references users(id) on delete cascade,
  -- People who decided on this profile (liked or passed) in the window.
  impressions     integer not null default 0 check (impressions >= 0),
  likes           integer not null default 0 check (likes >= 0),
  -- Sum of each of those people's own like rate: how many likes an average profile would get
  -- from the same people. Likes from selective people therefore count for more.
  expected_likes  real not null default 0 check (expected_likes >= 0),
  -- Smoothed ratio of likes to expected likes; null until there is enough history.
  score           real,
  band            smallint not null default 5 check (band between 1 and 10),
  updated_at      timestamptz not null default now()
);

-- Records of consent (UK GDPR Art. 7(1): be able to demonstrate it). One active record per purpose.
create table consents (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references users(id) on delete cascade,
  purpose         text not null check (purpose in ('sensitive_attributes')),
  policy_version  text not null,
  granted_at      timestamptz not null default now(),
  withdrawn_at    timestamptz,
  check (withdrawn_at is null or withdrawn_at >= granted_at)
);
create unique index consents_one_active on consents (user_id, purpose) where withdrawn_at is null;

-- Ethnicity and skin tone: keyed blind indexes only (HMAC-SHA-256 with a key that is not in the
-- database). Raw values are never stored. Withdrawing consent deletes both rows.
create table sensitive_attributes (
  user_id     uuid primary key references users(id) on delete cascade,
  consent_id  uuid not null references consents(id) on delete cascade,
  ethnicity   bytea[] not null default '{}' check (cardinality(ethnicity) <= 2),
  skin_tone   bytea,
  updated_at  timestamptz not null default now(),
  check (cardinality(ethnicity) > 0 or skin_tone is not null)
);
create table sensitive_preferences (
  user_id     uuid primary key references users(id) on delete cascade,
  consent_id  uuid not null references consents(id) on delete cascade,
  ethnicity   bytea[] not null default '{}' check (cardinality(ethnicity) <= 5),  -- empty = no preference
  skin_tone   bytea[] not null default '{}' check (cardinality(skin_tone) <= 10),
  updated_at  timestamptz not null default now(),
  check (cardinality(ethnicity) > 0 or cardinality(skin_tone) > 0)
);
