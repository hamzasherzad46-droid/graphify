-- Discovery Wheel (Phase 2). The server picks who the wheel lands on before it starts turning,
-- so spin allowances cannot be bypassed and the explanation shown to the member is the real one.
create table wheel_spins (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references users(id) on delete cascade,
  mode             text not null check (mode in ('compatibility', 'random')),
  result_user_id   uuid references users(id) on delete set null,
  -- What each slice showed (an interest label, never a name or photo), in clockwise order.
  segments         jsonb not null,
  result_index     smallint not null check (result_index >= 0),
  reasons          jsonb not null default '[]',
  allowance_source text not null default 'daily_free' check (allowance_source in ('daily_free', 'premium')),
  created_at       timestamptz not null default now()
);
create index wheel_spins_user_time on wheel_spins (user_id, created_at desc);
