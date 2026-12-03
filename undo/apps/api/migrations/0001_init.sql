-- UNDO Phase 1 schema. See docs/08-database-schema.md.

create extension if not exists citext;

create type user_status as enum ('active', 'suspended', 'banned');
create type gender as enum ('woman', 'man', 'nonbinary');
create type intent as enum ('dating', 'friendship', 'both');
create type moderation_status as enum ('pending', 'approved', 'rejected');
create type swipe_action as enum ('like', 'pass', 'unmatched');
create type code_purpose as enum ('verify_email', 'reset_password');
create type age_check_status as enum ('pending', 'passed', 'failed', 'expired', 'error');
create type report_status as enum ('open', 'actioned', 'dismissed');
create type staff_role as enum ('moderator', 'admin');

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------

create table users (
  id                uuid primary key default gen_random_uuid(),
  email             citext not null unique,
  email_verified_at timestamptz,
  password_hash     text not null,
  date_of_birth     date not null,
  status            user_status not null default 'active',
  suspended_until   timestamptz,
  age_verified_at   timestamptz,
  terms_version     text not null,
  privacy_version   text not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  last_active_at    timestamptz not null default now(),
  check (date_of_birth <= (current_date - interval '18 years'))
);

create table sessions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id) on delete cascade,
  token_hash    bytea not null unique,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz not null default now(),
  expires_at    timestamptz not null,
  revoked_at    timestamptz,
  user_agent    text
);
create index sessions_user on sessions (user_id) where revoked_at is null;

create table one_time_codes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references users(id) on delete cascade,
  purpose      code_purpose not null,
  code_hash    bytea not null,
  expires_at   timestamptz not null,
  consumed_at  timestamptz,
  attempts     smallint not null default 0,
  created_at   timestamptz not null default now()
);
create index one_time_codes_lookup on one_time_codes (user_id, purpose, created_at desc);

-- Outcome of age assurance only. No images or document data are stored.
create table age_checks (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references users(id) on delete cascade,
  provider            text not null,
  method              text not null,
  status              age_check_status not null default 'pending',
  provider_reference  text,
  created_at          timestamptz not null default now(),
  completed_at        timestamptz,
  unique (provider, provider_reference)
);
create index age_checks_user on age_checks (user_id, created_at desc);

create table staff_members (
  user_id     uuid primary key references users(id) on delete cascade,
  role        staff_role not null,
  created_at  timestamptz not null default now()
);

-- Keyed hashes of identifiers belonging to banned accounts, to prevent re-registration.
create table banned_identifiers (
  kind        text not null check (kind in ('email')),
  value_hash  bytea not null,
  reason      text not null,
  created_at  timestamptz not null default now(),
  primary key (kind, value_hash)
);

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------

create table profiles (
  user_id              uuid primary key references users(id) on delete cascade,
  display_name         text not null check (char_length(display_name) between 1 and 40),
  bio                  text not null default '' check (char_length(bio) <= 500),
  gender               gender not null,
  intent               intent not null,
  relationship_goal    text check (relationship_goal in ('long_term', 'short_term', 'open', 'figuring_out')),
  languages            text[] not null check (cardinality(languages) between 1 and 8),
  interests            text[] not null check (cardinality(interests) between 3 and 10),
  country_code         char(2) not null,
  city                 text not null check (char_length(city) between 1 and 80),
  -- Snapped to a 0.01 degree grid before storage; exact coordinates are never stored.
  lat_snapped          double precision check (lat_snapped between -90 and 90),
  lng_snapped          double precision check (lng_snapped between -180 and 180),
  location_updated_at  timestamptz,
  visible              boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check ((lat_snapped is null) = (lng_snapped is null))
);
create index profiles_location on profiles (lat_snapped, lng_snapped) where lat_snapped is not null;
create index profiles_country_city on profiles (country_code, lower(city));

create table photos (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references users(id) on delete cascade,
  storage_key        text not null unique,
  thumb_key          text not null unique,
  width              integer not null,
  height             integer not null,
  sha256             bytea not null,
  position           smallint not null check (position between 0 and 5),
  moderation_status  moderation_status not null default 'pending',
  rejection_reason   text,
  created_at         timestamptz not null default now(),
  reviewed_at        timestamptz,
  unique (user_id, position) deferrable initially immediate
);
create index photos_pending on photos (created_at) where moderation_status = 'pending';

create table discovery_preferences (
  user_id          uuid primary key references users(id) on delete cascade,
  seek_genders     gender[] not null check (cardinality(seek_genders) between 1 and 3),
  age_min          smallint not null check (age_min >= 18),
  age_max          smallint not null check (age_max <= 99),
  max_distance_km  smallint not null check (max_distance_km between 1 and 300),
  updated_at       timestamptz not null default now(),
  check (age_min <= age_max)
);

create table privacy_settings (
  user_id             uuid primary key references users(id) on delete cascade,
  show_distance       boolean not null default true,
  read_receipts       boolean not null default true,
  typing_indicators   boolean not null default true,
  show_active_status  boolean not null default true,
  updated_at          timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Matching
-- ---------------------------------------------------------------------------

create table swipes (
  actor_id    uuid not null references users(id) on delete cascade,
  target_id   uuid not null references users(id) on delete cascade,
  action      swipe_action not null,
  created_at  timestamptz not null default now(),
  primary key (actor_id, target_id),
  check (actor_id <> target_id)
);
create index swipes_target_like on swipes (target_id) where action = 'like';
create index swipes_target on swipes (target_id, actor_id);

create table matches (
  id          uuid primary key default gen_random_uuid(),
  user_low    uuid not null references users(id) on delete cascade,
  user_high   uuid not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  check (user_low < user_high),
  unique (user_low, user_high)
);
create index matches_user_high on matches (user_high);

-- ---------------------------------------------------------------------------
-- Messaging
-- ---------------------------------------------------------------------------

create table conversations (
  id               uuid primary key default gen_random_uuid(),
  match_id         uuid not null unique references matches(id) on delete cascade,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz
);

create table conversation_members (
  conversation_id       uuid not null references conversations(id) on delete cascade,
  user_id               uuid not null references users(id) on delete cascade,
  last_read_message_id  bigint not null default 0,
  joined_at             timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index conversation_members_user on conversation_members (user_id);

create table messages (
  id               bigint generated always as identity primary key,
  conversation_id  uuid not null references conversations(id) on delete cascade,
  sender_id        uuid references users(id) on delete set null,
  client_id        uuid not null,
  body             text not null check (char_length(body) between 1 and 2000),
  has_link         boolean not null default false,
  created_at       timestamptz not null default now(),
  unique (conversation_id, sender_id, client_id)
);
create index messages_conversation on messages (conversation_id, id desc);

create table message_reactions (
  message_id  bigint not null references messages(id) on delete cascade,
  user_id     uuid not null references users(id) on delete cascade,
  emoji       text not null check (emoji in ('❤️', '😂', '😮', '😢', '👍', '🔥')),
  created_at  timestamptz not null default now(),
  primary key (message_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Safety
-- ---------------------------------------------------------------------------

create table blocks (
  blocker_id  uuid not null references users(id) on delete cascade,
  blocked_id  uuid not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on blocks (blocked_id);

create table reports (
  id                uuid primary key default gen_random_uuid(),
  reporter_id       uuid references users(id) on delete set null,
  reported_user_id  uuid references users(id) on delete set null,
  category          text not null,
  priority          smallint not null check (priority between 1 and 4),
  context           text not null check (context in ('profile', 'conversation', 'other')),
  details           text not null default '' check (char_length(details) <= 2000),
  -- Evidence is copied at report time so it survives unmatch, block and account deletion.
  snapshot          jsonb not null,
  evidence          jsonb not null default '[]',
  status            report_status not null default 'open',
  created_at        timestamptz not null default now(),
  resolved_at       timestamptz,
  resolved_by       uuid references users(id) on delete set null,
  resolution_action text,
  resolution_note   text
);
create index reports_open on reports (priority, created_at) where status = 'open';
create index reports_reported_user on reports (reported_user_id);

create table moderation_actions (
  id              uuid primary key default gen_random_uuid(),
  staff_user_id   uuid references users(id) on delete set null,
  target_user_id  uuid references users(id) on delete set null,
  report_id       uuid references reports(id) on delete set null,
  photo_id        uuid,
  action          text not null check (action in ('warn', 'suspend', 'ban', 'unban', 'approve_photo', 'reject_photo', 'dismiss_report')),
  reason          text not null,
  expires_at      timestamptz,
  created_at      timestamptz not null default now()
);
create index moderation_actions_target on moderation_actions (target_user_id, created_at desc);

-- Append-only audit log. IDs are stored as plain values (no foreign keys) so the record
-- outlives the rows it describes.
create table audit_log (
  id          bigint generated always as identity primary key,
  actor_kind  text not null check (actor_kind in ('user', 'staff', 'system')),
  actor_id    uuid,
  action      text not null,
  target_kind text,
  target_id   text,
  metadata    jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index audit_log_target on audit_log (target_kind, target_id);

create function audit_log_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'audit_log is append-only';
end;
$$;
create trigger audit_log_no_update before update or delete on audit_log
  for each row execute function audit_log_append_only();
create trigger audit_log_no_truncate before truncate on audit_log
  for each statement execute function audit_log_append_only();
