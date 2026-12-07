-- Notifications by Web Push (no outside account: the server signs with its own VAPID key and
-- encrypts each message for the browser). A subscription belongs to the session that made it, so
-- signing out of a device stops its notifications.

create table push_subscriptions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references users(id) on delete cascade,
  session_id       uuid not null references sessions(id) on delete cascade,
  endpoint         text not null unique check (char_length(endpoint) between 10 and 1024),
  p256dh           text not null,
  auth             text not null,
  user_agent       text,
  created_at       timestamptz not null default now(),
  last_success_at  timestamptz,
  failures         integer not null default 0
);
create index push_subscriptions_user on push_subscriptions (user_id);

-- What to be told about. Without a row, everything is on and previews are off.
create table notification_settings (
  user_id     uuid primary key references users(id) on delete cascade,
  messages    boolean not null default true,
  matches     boolean not null default true,
  plans       boolean not null default true,
  -- Show who it's from and what it says. Off by default: a lock screen can be seen by others.
  previews    boolean not null default false,
  updated_at  timestamptz not null default now()
);

-- Open app windows that are on screen, so nobody is notified about what they're already looking at.
-- Kept fresh by the realtime heartbeat; rows older than a minute or so are ignored.
create table realtime_presence (
  connection_id  uuid primary key,
  user_id        uuid not null references users(id) on delete cascade,
  visible        boolean not null default false,
  seen_at        timestamptz not null default now()
);
create index realtime_presence_user on realtime_presence (user_id) where visible;

-- Planner Lite: a reminder about two hours before a confirmed plan (cleared if it's reopened).
alter table outings add column reminder_sent_at timestamptz;
