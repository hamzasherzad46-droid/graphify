-- =============================================================================
-- Uni Circle: core schema
--
-- What this file does:
--   * Creates every table, its columns, constraints and indexes.
--   * Turns on row-level security (RLS) on every table. With RLS on and no
--     policies yet, NOBODY using the app can read or write anything. That is
--     the "private by default" starting point. The policies that open up
--     exactly what each user may see come in the next migration (stage 2).
--
-- Conventions:
--   * Every id is a uuid. A user's id is the same as their Supabase auth id.
--   * Times are `timestamptz` (stored in UTC, shown in UK time by the app).
--   * `on delete cascade` from profiles means deleting an account removes all
--     of that person's rows automatically.
-- =============================================================================

create extension if not exists pgcrypto;  -- gen_random_uuid()

-- -----------------------------------------------------------------------------
-- Fixed lists of allowed values (Postgres "enums")
-- -----------------------------------------------------------------------------
create type event_kind          as enum ('lecture', 'seminar', 'lab', 'tutorial', 'exam', 'other');
create type event_source        as enum ('manual', 'ics');
create type recording_status    as enum ('uploading', 'queued', 'transcribing', 'writing_notes',
                                         'making_study_items', 'ready', 'failed');
create type study_item_type     as enum ('quiz_question', 'flashcard');
create type difficulty_level    as enum ('easy', 'medium', 'hard');
create type chat_role           as enum ('user', 'assistant');
create type assignment_status   as enum ('draft', 'active', 'submitted');
create type friendship_status   as enum ('pending', 'accepted');
create type conversation_kind   as enum ('direct', 'group', 'class', 'study_group');
create type member_role         as enum ('owner', 'admin', 'member');
create type share_item_type     as enum ('lecture_notes', 'quiz_deck');
create type share_target_type   as enum ('user', 'conversation');
create type report_target_type  as enum ('message', 'user', 'share');
create type report_status       as enum ('open', 'actioned', 'dismissed');
create type push_platform       as enum ('ios', 'android');

-- Keeps `updated_at` columns current on every update.
create function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- =============================================================================
-- Universities, people and modules
-- =============================================================================

create table universities (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique,
  -- e.g. {'manchester.ac.uk','student.manchester.ac.uk'}; stored lower-case.
  email_domains  text[] not null check (cardinality(email_domains) > 0),
  created_at     timestamptz not null default now()
);
create index universities_email_domains_idx on universities using gin (email_domains);

create table profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  uni_id        uuid references universities (id),
  display_name  text check (char_length(display_name) between 1 and 60),
  course        text check (char_length(course) <= 120),
  year          smallint check (year between 1 and 7),
  birth_year    smallint check (birth_year between 1900 and 2100),
  verified_at   timestamptz,          -- set when the uni email code is confirmed
  is_admin      boolean not null default false,  -- can open the reports review screen
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index profiles_uni_idx on profiles (uni_id);
create trigger profiles_updated_at before update on profiles
  for each row execute function set_updated_at();

create table modules (
  id          uuid primary key default gen_random_uuid(),
  uni_id      uuid not null references universities (id) on delete cascade,
  code        text not null check (char_length(code) between 1 and 30),
  title       text not null check (char_length(title) between 1 and 200),
  created_by  uuid references profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (uni_id, code)
);

create table enrolments (
  user_id     uuid not null references profiles (id) on delete cascade,
  module_id   uuid not null references modules (id) on delete cascade,
  colour      text not null default '#6E7BF2' check (colour ~ '^#[0-9A-Fa-f]{6}$'),
  -- The one-time "I have permission to record this module" tick.
  recording_permission_at timestamptz,
  created_at  timestamptz not null default now(),
  primary key (user_id, module_id)
);
create index enrolments_module_idx on enrolments (module_id);

-- =============================================================================
-- Timetable
-- =============================================================================

create table timetable_sources (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references profiles (id) on delete cascade,
  ics_url         text not null check (ics_url ~* '^(https|webcal)://'),
  last_synced_at  timestamptz,
  last_error      text,
  created_at      timestamptz not null default now(),
  unique (user_id, ics_url)
);

create table events (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references profiles (id) on delete cascade,
  module_id         uuid references modules (id) on delete set null,
  source_id         uuid references timetable_sources (id) on delete cascade,
  kind              event_kind not null default 'lecture',
  title             text not null check (char_length(title) between 1 and 200),
  starts_at         timestamptz not null,
  ends_at           timestamptz not null,
  location          text check (char_length(location) <= 200),
  source            event_source not null default 'manual',
  external_uid      text,             -- the UID from the .ics file
  reminder_sent_at  timestamptz,      -- stops a lecture reminder being sent twice
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (ends_at > starts_at),
  check ((source = 'ics') = (external_uid is not null))
);
-- The 6-hourly sync upserts on this pair.
create unique index events_external_uid_key on events (user_id, external_uid);
create index events_user_time_idx on events (user_id, starts_at);
create index events_reminder_idx on events (starts_at) where reminder_sent_at is null;
create trigger events_updated_at before update on events
  for each row execute function set_updated_at();

-- =============================================================================
-- Recordings and AI output
-- =============================================================================

create table recordings (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references profiles (id) on delete cascade,
  module_id                uuid not null references modules (id),
  event_id                 uuid references events (id) on delete set null,
  title                    text not null check (char_length(title) between 1 and 200),
  audio_path               text,      -- storage path: audio/<user_id>/<recording_id>.m4a
  duration_s               integer check (duration_s >= 0),
  status                   recording_status not null default 'uploading',
  error                    text,      -- last failure message, shown in the app
  attempts                 smallint not null default 0,
  permission_confirmed_at  timestamptz not null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index recordings_user_idx on recordings (user_id, created_at desc);
create index recordings_module_idx on recordings (module_id);
create trigger recordings_updated_at before update on recordings
  for each row execute function set_updated_at();

-- One transcript per recording.
create table transcripts (
  recording_id   uuid primary key references recordings (id) on delete cascade,
  text           text not null,
  -- [{ "start": 12.4, "end": 17.9, "text": "..." }, ...] (seconds)
  segments       jsonb not null default '[]' check (jsonb_typeof(segments) = 'array'),
  search_vector  tsvector generated always as (to_tsvector('english', text)) stored,
  created_at     timestamptz not null default now()
);
create index transcripts_search_idx on transcripts using gin (search_vector);

-- One set of notes per recording.
create table lecture_notes (
  recording_id  uuid primary key references recordings (id) on delete cascade,
  summary       text not null,
  notes_md      text not null,
  -- [{ "text": "...", "start": 512.0 }]
  highlights    jsonb not null default '[]' check (jsonb_typeof(highlights) = 'array'),
  -- [{ "term": "...", "definition": "...", "start": 300.5 }]
  key_terms     jsonb not null default '[]' check (jsonb_typeof(key_terms) = 'array'),
  created_at    timestamptz not null default now()
);

create table study_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles (id) on delete cascade,
  recording_id  uuid not null references recordings (id) on delete cascade,
  type          study_item_type not null,
  difficulty    difficulty_level not null,
  -- quiz:  { question, options[], answer_index, explanation, source_start }
  -- card:  { front, back, source_start }
  payload       jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at    timestamptz not null default now()
);
create index study_items_recording_idx on study_items (recording_id, type, difficulty);

create table study_attempts (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references profiles (id) on delete cascade,
  study_item_id  uuid not null references study_items (id) on delete cascade,
  correct        boolean not null,    -- for flashcards: true = "know", false = "don't know"
  answered_at    timestamptz not null default now()
);
create index study_attempts_user_item_idx on study_attempts (user_id, study_item_id, answered_at desc);

create table tutor_messages (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references profiles (id) on delete cascade,
  module_id       uuid not null references modules (id) on delete cascade,
  role            chat_role not null,
  content         text not null,
  -- [{ "recording_id": "...", "start": 61.0, "end": 75.5 }]
  cited_segments  jsonb not null default '[]' check (jsonb_typeof(cited_segments) = 'array'),
  created_at      timestamptz not null default now()
);
create index tutor_messages_thread_idx on tutor_messages (user_id, module_id, created_at);

-- =============================================================================
-- Assignments and grades
-- =============================================================================

create table assignments (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references profiles (id) on delete cascade,
  module_id        uuid references modules (id) on delete set null,
  title            text not null check (char_length(title) between 1 and 200),
  due_at           timestamptz,
  word_count       integer check (word_count > 0),
  weighting        numeric(5,2) check (weighting > 0 and weighting <= 100),  -- % of the module
  brief_path       text,              -- storage path: briefs/<user_id>/<file>
  -- { "marking": [{ "name", "weight_pct", "description" }], "submission": ["..."] }
  criteria         jsonb not null default '{}' check (jsonb_typeof(criteria) = 'object'),
  status           assignment_status not null default 'draft',  -- draft = brief scanned, not yet confirmed
  reminders_sent   smallint[] not null default '{}',            -- e.g. {7,3} = 7- and 3-day reminders sent
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index assignments_user_due_idx on assignments (user_id, due_at);
create trigger assignments_updated_at before update on assignments
  for each row execute function set_updated_at();

create table assignment_tasks (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid not null references assignments (id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 200),
  due_at         timestamptz,
  est_minutes    integer check (est_minutes > 0),
  marks_impact   smallint not null default 3 check (marks_impact between 1 and 5),  -- used by emergency mode
  done           boolean not null default false,
  position       integer not null,
  created_at     timestamptz not null default now()
);
create index assignment_tasks_assignment_idx on assignment_tasks (assignment_id, position);

create table assessments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles (id) on delete cascade,
  module_id   uuid not null references modules (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  weight_pct  numeric(5,2) not null check (weight_pct > 0 and weight_pct <= 100),
  mark_pct    numeric(5,2) check (mark_pct between 0 and 100),  -- null = not taken yet
  created_at  timestamptz not null default now()
);
create index assessments_user_module_idx on assessments (user_id, module_id);

-- =============================================================================
-- Focus mode
-- =============================================================================

create table focus_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profiles (id) on delete cascade,
  started_at   timestamptz not null default now(),
  planned_min  smallint not null check (planned_min between 1 and 600),
  ends_at      timestamptz not null,
  ended_at     timestamptz,           -- set when the timer finishes or the student ends early
  completed    boolean not null default false,
  check (ends_at > started_at)
);
-- At most one unfinished session per student.
create unique index focus_sessions_one_open on focus_sessions (user_id) where ended_at is null;

-- =============================================================================
-- Social
-- =============================================================================

-- One row per pair. user_a is always the smaller id, so a pair can't appear twice.
create table friendships (
  user_a        uuid not null references profiles (id) on delete cascade,
  user_b        uuid not null references profiles (id) on delete cascade,
  status        friendship_status not null default 'pending',
  requested_by  uuid not null,
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz,
  primary key (user_a, user_b),
  check (user_a < user_b),
  check (requested_by in (user_a, user_b))
);
create index friendships_user_b_idx on friendships (user_b);

create table blocks (
  blocker_id  uuid not null references profiles (id) on delete cascade,
  blocked_id  uuid not null references profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on blocks (blocked_id);

create table conversations (
  id               uuid primary key default gen_random_uuid(),
  kind             conversation_kind not null,
  title            text check (char_length(title) <= 100),
  module_id        uuid references modules (id) on delete cascade,
  created_by       uuid references profiles (id) on delete set null,
  last_message_at  timestamptz,
  created_at       timestamptz not null default now(),
  check ((kind = 'class') = (module_id is not null))
);
-- Exactly one class chat per module.
create unique index conversations_one_class_per_module on conversations (module_id) where kind = 'class';

create table conversation_members (
  conversation_id  uuid not null references conversations (id) on delete cascade,
  user_id          uuid not null references profiles (id) on delete cascade,
  role             member_role not null default 'member',
  muted_until      timestamptz,
  last_read_at     timestamptz not null default now(),  -- drives "unread messages" on Home
  joined_at        timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on conversation_members (user_id);

create table messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references conversations (id) on delete cascade,
  sender_id        uuid references profiles (id) on delete set null,
  body             text check (char_length(body) <= 4000),
  attachment_path  text,              -- files only (no photos/video in v1)
  -- { "share_id", "item_type", "item_id", "title" }
  shared_item      jsonb check (shared_item is null or jsonb_typeof(shared_item) = 'object'),
  deleted_at       timestamptz,
  created_at       timestamptz not null default now(),
  -- A live message needs some content; a deleted one has its content wiped.
  check (deleted_at is not null or body is not null or attachment_path is not null or shared_item is not null)
);
create index messages_conversation_idx on messages (conversation_id, created_at desc);

-- "Owner shared item X with user Y / chat Z". item_id is the recording id for
-- both lecture notes and quiz decks (a deck = that recording's study items).
-- Audio and transcripts are never shareable.
create table shares (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references profiles (id) on delete cascade,
  item_type    share_item_type not null,
  item_id      uuid not null references recordings (id) on delete cascade,
  target_type  share_target_type not null,
  target_id    uuid not null,
  created_at   timestamptz not null default now(),
  unique (item_type, item_id, target_type, target_id)
);
create index shares_target_idx on shares (target_type, target_id);

create table study_sessions (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references conversations (id) on delete cascade,
  created_by       uuid references profiles (id) on delete set null,
  starts_at        timestamptz not null,
  location         text check (char_length(location) <= 200),
  created_at       timestamptz not null default now()
);
create index study_sessions_conversation_idx on study_sessions (conversation_id, starts_at);

create table reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid references profiles (id) on delete set null,
  target_type  report_target_type not null,
  target_id    uuid not null,
  reason       text not null check (char_length(reason) between 1 and 1000),
  status       report_status not null default 'open',
  reviewed_at  timestamptz,
  reviewed_by  uuid references profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index reports_open_idx on reports (created_at) where status = 'open';

-- =============================================================================
-- Notifications
-- =============================================================================

create table notification_prefs (
  user_id         uuid primary key references profiles (id) on delete cascade,
  -- Per-category on/off switches plus the lecture reminder lead time.
  prefs           jsonb not null default '{
                    "lecture_reminders": true,
                    "lecture_reminder_minutes": 10,
                    "timetable_changes": true,
                    "deadlines": true,
                    "tasks_digest": true,
                    "notes_ready": true,
                    "messages": true
                  }' check (jsonb_typeof(prefs) = 'object'),
  quiet_start     time,               -- e.g. 22:00 (UK time)
  quiet_end       time,               -- e.g. 07:30
  last_digest_at  timestamptz,        -- enforces "at most once a day"
  updated_at      timestamptz not null default now()
);
create trigger notification_prefs_updated_at before update on notification_prefs
  for each row execute function set_updated_at();

create table push_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles (id) on delete cascade,
  token         text not null unique,
  platform      push_platform not null,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create index push_tokens_user_idx on push_tokens (user_id);

-- =============================================================================
-- Private by default: RLS on for every table. No policies yet = no access
-- for app users. (Edge Functions use the service role, which bypasses RLS.)
-- =============================================================================
alter table universities          enable row level security;
alter table profiles              enable row level security;
alter table modules               enable row level security;
alter table enrolments            enable row level security;
alter table timetable_sources     enable row level security;
alter table events                enable row level security;
alter table recordings            enable row level security;
alter table transcripts           enable row level security;
alter table lecture_notes         enable row level security;
alter table study_items           enable row level security;
alter table study_attempts        enable row level security;
alter table tutor_messages        enable row level security;
alter table assignments           enable row level security;
alter table assignment_tasks      enable row level security;
alter table assessments           enable row level security;
alter table focus_sessions        enable row level security;
alter table friendships           enable row level security;
alter table blocks                enable row level security;
alter table conversations         enable row level security;
alter table conversation_members  enable row level security;
alter table messages              enable row level security;
alter table shares                enable row level security;
alter table study_sessions        enable row level security;
alter table reports               enable row level security;
alter table notification_prefs    enable row level security;
alter table push_tokens           enable row level security;
