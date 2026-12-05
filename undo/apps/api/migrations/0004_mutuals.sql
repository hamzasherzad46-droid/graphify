-- Mutuals (Phase 2): connections between people who know each other, made inside UNDO.
create type connection_status as enum ('pending', 'accepted');

create table connections (
  user_low     uuid not null references users(id) on delete cascade,
  user_high    uuid not null references users(id) on delete cascade,
  requested_by uuid not null references users(id) on delete cascade,
  status       connection_status not null default 'pending',
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  primary key (user_low, user_high),
  check (user_low < user_high),
  check (requested_by in (user_low, user_high)),
  check ((status = 'accepted') = (accepted_at is not null))
);
create index connections_high on connections (user_high);

-- A personal code someone can give to people they know, so they can send a connection request.
-- Resetting it stops old copies from working.
create table connect_codes (
  user_id    uuid primary key references users(id) on delete cascade,
  code       text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  created_at timestamptz not null default now()
);

-- 'connections': people connected to you can see you as a shared connection.
-- 'off': you are never shown as a shared connection and nobody is introduced through you.
alter table privacy_settings
  add column mutuals_visibility text not null default 'connections'
    check (mutuals_visibility in ('connections', 'off'));
