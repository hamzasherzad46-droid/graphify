-- Dating phases 4 and 5: Matchmaker, Blind Date, Right Now and IRL (events and group plans), with
-- the safety tools for meeting in person (a trusted contact, a safety link and a check-in timer).

-- Where a match came from, so the chat can say who introduced them or that it is a blind date.
alter table matches add column origin text not null default 'swipe'
  check (origin in ('swipe', 'matchmaker', 'blind_date', 'right_now'));

-- "Friends can introduce me" (Matchmaker). Off means nobody can send you an intro.
alter table privacy_settings add column allow_intros boolean not null default true;

-- ---------------------------------------------------------------------------
-- Matchmaker: a friend introduces two of their connections. Each answers privately. A decline is
-- never shown to anyone: to the other person and the friend, the intro just runs out.
-- ---------------------------------------------------------------------------
create table intros (
  id                uuid primary key default gen_random_uuid(),
  matchmaker_id     uuid not null references users(id) on delete cascade,
  user_low          uuid not null references users(id) on delete cascade,
  user_high         uuid not null references users(id) on delete cascade,
  note              text not null check (char_length(note) between 1 and 300),
  -- A blind date: no photos until both reveal after the date. The friend picks when, where and the vibe.
  blind             boolean not null default false,
  blind_starts_at   timestamptz,
  blind_vibe        text check (blind_vibe in ('coffee', 'drinks', 'food', 'culture', 'walk')),
  blind_area        text check (char_length(blind_area) between 1 and 80),
  blind_lat         double precision check (blind_lat between -90 and 90),
  blind_lng         double precision check (blind_lng between -180 and 180),
  low_answer        text check (low_answer in ('accepted', 'declined')),
  low_answered_at   timestamptz,
  high_answer       text check (high_answer in ('accepted', 'declined')),
  high_answered_at  timestamptz,
  match_id          uuid references matches(id) on delete set null,
  matched_at        timestamptz,
  -- Closed early: the friend withdrew it, the two matched through another intro, or they can no
  -- longer be matched (a block, a ban, an account deleted).
  closed_at         timestamptz,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null,
  check (user_low < user_high),
  check (matchmaker_id <> user_low and matchmaker_id <> user_high),
  check ((low_answer is null) = (low_answered_at is null)),
  check ((high_answer is null) = (high_answered_at is null)),
  check (not blind or (blind_starts_at is not null and blind_vibe is not null and blind_area is not null
                       and blind_lat is not null and blind_lng is not null))
);
create index intros_low on intros (user_low, created_at desc);
create index intros_high on intros (user_high, created_at desc);
create index intros_matchmaker on intros (matchmaker_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Meetups: a blind date (from the pool or a friend's intro) or a Right Now meet. One per match.
-- The venue is a suggestion from OpenStreetMap; nothing is booked.
-- ---------------------------------------------------------------------------
create table meetups (
  id              uuid primary key default gen_random_uuid(),
  match_id        uuid not null unique references matches(id) on delete cascade,
  kind            text not null check (kind in ('blind_date', 'right_now')),
  user_low        uuid not null references users(id) on delete cascade,
  user_high       uuid not null references users(id) on delete cascade,
  starts_at       timestamptz not null,
  vibe            text not null check (vibe in ('coffee', 'drinks', 'food', 'culture', 'walk', 'casual')),
  area            text not null check (char_length(area) between 1 and 80),
  lat             double precision not null check (lat between -90 and 90),
  lng             double precision not null check (lng between -180 and 180),
  venue           jsonb,
  venue_status    text not null default 'pending' check (venue_status in ('pending', 'found', 'none')),
  -- Tries at finding a venue; after a few failures the app says to pick a busy public place.
  venue_attempts  smallint not null default 0,
  -- Blind dates: photos show once both have tapped reveal (which opens after the date).
  low_reveal_at   timestamptz,
  high_reveal_at  timestamptz,
  intro_id        uuid references intros(id) on delete set null,
  created_at      timestamptz not null default now(),
  check (user_low < user_high),
  check (kind = 'blind_date' or (low_reveal_at is null and high_reveal_at is null))
);
create index meetups_low on meetups (user_low);
create index meetups_high on meetups (user_high);

-- The blind date pool: one entry per person while they wait for a match.
create table blind_pool (
  user_id       uuid primary key references users(id) on delete cascade,
  window_start  timestamptz not null,
  window_end    timestamptz not null,
  vibe          text not null check (vibe in ('coffee', 'drinks', 'food', 'culture', 'walk')),
  area          text not null check (char_length(area) between 1 and 80),
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  created_at    timestamptz not null default now(),
  check (window_end > window_start)
);

-- ---------------------------------------------------------------------------
-- Right Now: available for the next 1 to 4 hours, for one thing. Coordinates are snapped to the
-- same 0.01° grid as profile locations before they are stored.
-- ---------------------------------------------------------------------------
create table right_now (
  user_id     uuid primary key references users(id) on delete cascade,
  intent      text not null check (intent in ('coffee', 'food', 'drinks', 'walk', 'casual')),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  started_at  timestamptz not null default now(),
  ends_at     timestamptz not null,
  check (ends_at > started_at and ends_at <= started_at + interval '4 hours 1 minute')
);
create index right_now_ends on right_now (ends_at);

-- A request to meet now. Both must accept: sending is the sender's yes. A decline is private.
create table right_now_requests (
  from_id      uuid not null references users(id) on delete cascade,
  to_id        uuid not null references users(id) on delete cascade,
  intent       text not null check (intent in ('coffee', 'food', 'drinks', 'walk', 'casual')),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  answer       text check (answer in ('accepted', 'declined')),
  answered_at  timestamptz,
  primary key (from_id, to_id),
  check (from_id <> to_id),
  check ((answer is null) = (answered_at is null))
);
create index right_now_requests_to on right_now_requests (to_id);

-- ---------------------------------------------------------------------------
-- Safety: one trusted contact, and safety links with a check-in timer. The link's token is kept
-- only as a hash. What was shared is copied, so the link keeps working if the match is removed.
-- ---------------------------------------------------------------------------
create table trusted_contacts (
  user_id     uuid primary key references users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  email       text not null check (char_length(email) between 3 and 254),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table safety_checkins (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references users(id) on delete cascade,
  meetup_id       uuid references meetups(id) on delete set null,
  token_hash      bytea not null unique,
  contact_name    text not null,
  contact_email   text not null,
  details         jsonb not null,
  check_in_at     timestamptz not null,
  status          text not null default 'active' check (status in ('active', 'ok', 'alerted', 'stopped')),
  check_on_me_at  timestamptz,
  alert_sent_at   timestamptz,
  ok_at           timestamptz,
  created_at      timestamptz not null default now(),
  -- The safety link stops showing anything after this.
  expires_at      timestamptz not null
);
create index safety_checkins_user on safety_checkins (user_id, created_at desc);
create index safety_checkins_due on safety_checkins (check_in_at) where status = 'active';

-- ---------------------------------------------------------------------------
-- IRL events: "I'm going". Only what's needed to list them is kept (the provider's id, the name
-- and the date), and it is deleted the day after the event.
-- ---------------------------------------------------------------------------
create table event_going (
  user_id     uuid not null references users(id) on delete cascade,
  provider    text not null check (provider in ('ticketmaster')),
  event_id    text not null check (char_length(event_id) between 1 and 64),
  name        text not null check (char_length(name) between 1 and 200),
  starts_on   date not null,
  -- Shown to other people going (who show themselves too).
  visible     boolean not null default false,
  created_at  timestamptz not null default now(),
  primary key (user_id, provider, event_id)
);
create index event_going_event on event_going (provider, event_id);

-- Short-lived copies of answers from outside services (OpenStreetMap, Ticketmaster), so the same
-- question is not asked again within minutes. Old entries are deleted.
create table external_cache (
  key         text primary key,
  value       jsonb not null,
  fetched_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- IRL group plans: anyone can host. Others ask to join; the host approves. Approved people see the
-- address and the group chat.
-- ---------------------------------------------------------------------------
create table group_plans (
  id            uuid primary key default gen_random_uuid(),
  host_id       uuid not null references users(id) on delete cascade,
  title         text not null check (char_length(title) between 3 and 80),
  starts_at     timestamptz not null,
  area          text not null check (char_length(area) between 1 and 80),
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  address       text not null check (char_length(address) between 3 and 200),
  cap           smallint not null check (cap between 2 and 30),
  vibe          text not null check (vibe in ('chill', 'party', 'drinks', 'food', 'music', 'active', 'culture')),
  audience      text not null check (audience in ('friends', 'dating', 'both')),
  cancelled_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index group_plans_upcoming on group_plans (starts_at) where cancelled_at is null;
create index group_plans_host on group_plans (host_id);

create table group_plan_members (
  plan_id       uuid not null references group_plans(id) on delete cascade,
  user_id       uuid not null references users(id) on delete cascade,
  status        text not null check (status in ('host', 'requested', 'approved', 'declined', 'left', 'removed')),
  note          text check (char_length(note) <= 140),
  requested_at  timestamptz not null default now(),
  decided_at    timestamptz,
  last_read_id  bigint not null default 0,
  primary key (plan_id, user_id)
);
create index group_plan_members_user on group_plan_members (user_id);

create table group_messages (
  id          bigserial primary key,
  plan_id     uuid not null references group_plans(id) on delete cascade,
  sender_id   uuid references users(id) on delete set null,
  body        text not null check (char_length(body) between 1 and 1000),
  has_link    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index group_messages_plan on group_messages (plan_id, id);
