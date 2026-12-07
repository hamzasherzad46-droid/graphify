-- Planner Lite: two matched people plan something together. Either can start a plan, add ideas
-- (what, optionally where, and when), and vote yes or no on each; an idea both said yes to can be
-- confirmed, and the confirmed plan can be added to a calendar. Nothing is booked or sold.
--
-- This is the "plan only" part of the Phase 4 Planner (docs/08 §8.4). A plan belongs to a match,
-- so it ends with the match (unmatch, block, account deletion), like the conversation.

create table outings (
  id                uuid primary key default gen_random_uuid(),
  match_id          uuid not null references matches(id) on delete cascade,
  creator_id        uuid references users(id) on delete set null,
  title             text not null check (char_length(title) between 1 and 80),
  status            text not null default 'planning' check (status in ('planning', 'confirmed', 'cancelled')),
  chosen_option_id  uuid,
  confirmed_at      timestamptz,
  cancelled_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index outings_match on outings (match_id, created_at desc);

create table outing_options (
  id           uuid primary key default gen_random_uuid(),
  outing_id    uuid not null references outings(id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 80),
  place        text check (char_length(place) between 1 and 120),
  starts_at    timestamptz not null,
  proposed_by  uuid references users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index outing_options_outing on outing_options (outing_id, starts_at);

alter table outings add constraint outings_chosen_option_fk
  foreign key (chosen_option_id) references outing_options(id) on delete set null;

create table outing_votes (
  option_id   uuid not null references outing_options(id) on delete cascade,
  user_id     uuid not null references users(id) on delete cascade,
  value       smallint not null check (value in (-1, 1)),
  updated_at  timestamptz not null default now(),
  primary key (option_id, user_id)
);
