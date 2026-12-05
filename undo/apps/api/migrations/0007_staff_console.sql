-- Phase 2: the moderation console and staff two-step sign-in.
--
-- Staff confirm a code from an authenticator app (RFC 6238) as well as their password. The secret
-- is stored encrypted (AES-256-GCM, key derived from APP_SECRET); recovery codes only as keyed
-- hashes. A session that passes the check records when, and staff tools require a recent check.

create table staff_two_step (
  user_id         uuid primary key references users(id) on delete cascade,
  secret          bytea not null,
  -- Null while being set up: the first correct code confirms it.
  confirmed_at    timestamptz,
  -- The last 30-second step accepted, so a code cannot be used twice.
  last_used_step  bigint not null default 0,
  created_at      timestamptz not null default now()
);

create table staff_recovery_codes (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references users(id) on delete cascade,
  code_hash  bytea not null unique,
  used_at    timestamptz
);
create index staff_recovery_codes_user on staff_recovery_codes (user_id);

alter table sessions add column staff_verified_at timestamptz;
