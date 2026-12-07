-- AI Best Friend (docs/01-product-analysis.md). What people write to it, its replies and what it
-- remembers are encrypted by the server with a key for each person (derived from a master key held
-- outside the database), so a copy of the database alone can't be read. Staff tools never show any
-- of it. Everything goes when the account is deleted.

create table companion_settings (
  user_id         uuid primary key references users(id) on delete cascade,
  nickname        text not null check (char_length(nickname) between 1 and 30),
  tone            text not null check (tone in ('playful', 'balanced', 'calm', 'direct')),
  humour          smallint not null check (humour between 0 and 5),
  memory_enabled  boolean not null,
  -- When the person confirmed they understand it is an AI, not a person.
  disclosed_at    timestamptz not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table companion_messages (
  id          uuid primary key default gen_random_uuid(),
  seq         bigint generated always as identity,
  user_id     uuid not null references users(id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  -- A reply is 'pending' while it is being written; 'failed' if it couldn't be.
  status      text not null default 'complete' check (status in ('pending', 'complete', 'failed')),
  ciphertext  bytea not null,
  key_id      text not null,
  -- 'crisis' (crisis resources shown), 'break_reminder', 'refused'.
  flags       text[] not null default '{}',
  -- The app's id for a message it sent, so a retried send isn't stored twice.
  client_id   uuid,
  model       text,
  tokens_in   integer,
  tokens_out  integer,
  created_at  timestamptz not null default now()
);
create index companion_messages_user_seq on companion_messages (user_id, seq);
create unique index companion_messages_client on companion_messages (user_id, client_id) where client_id is not null;
create index companion_messages_pending on companion_messages (created_at) where status = 'pending';

create table companion_memories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  ciphertext  bytea not null,
  key_id      text not null,
  -- 'ai' when AI Best Friend noted it from a conversation, 'you' when the person added or edited it.
  source      text not null check (source in ('ai', 'you')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index companion_memories_user on companion_memories (user_id, created_at);

-- Replies per day, for the daily limit and cost tracking. Counts only, no content.
create table companion_usage (
  user_id     uuid not null references users(id) on delete cascade,
  day         date not null,
  messages    integer not null default 0,
  tokens_in   integer not null default 0,
  tokens_out  integer not null default 0,
  primary key (user_id, day)
);
