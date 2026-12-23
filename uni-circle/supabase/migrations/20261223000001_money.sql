-- =============================================================================
-- Uni Circle: "Safe to spend today"
--
-- What a student types in so the app can work out one number. Nothing here
-- comes from a bank, and there are no account numbers.
--
-- These are the most private rows in the app: only the owner can ever read
-- them. There is no sharing, and admins can't see them either.
-- Amounts are whole pence, so no rounding errors. Dates are plain calendar
-- dates (the day a bill leaves), not moments in time.
-- =============================================================================

create type money_direction as enum ('out', 'in');
create type money_repeat    as enum ('once', 'week', 'fortnight', 'fourweek', 'month');
create type money_log_kind  as enum ('spend', 'food');

-- One row per student: the last balance they typed, and what to keep back.
create table money_settings (
  user_id            uuid primary key default auth.uid() references profiles (id) on delete cascade,
  -- Balance at the START of balance_on: anything logged that day is taken off it.
  balance_pence      integer check (balance_pence between -100000000 and 100000000),
  balance_on         date,
  balance_at         timestamptz,
  food_weekly_pence  integer not null default 0 check (food_weekly_pence between 0 and 10000000),
  cushion_pence      integer not null default 0 check (cushion_pence between 0 and 100000000),
  term_starts_on     date,               -- makes "week 10" mean week 10 of term
  updated_at         timestamptz not null default now(),
  check ((balance_pence is null) = (balance_on is null))
);
create trigger money_settings_updated_at before update on money_settings
  for each row execute function set_updated_at();

-- Rent, bills, loan instalments and paydays.
create table money_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references profiles (id) on delete cascade,
  direction     money_direction not null,
  name          text not null check (char_length(name) between 1 and 40),
  amount_pence  integer not null check (amount_pence between 1 and 100000000),
  due_on        date not null,
  repeats       money_repeat not null default 'once',
  ends_on       date check (ends_on >= due_on),
  created_at    timestamptz not null default now()
);
create index money_items_user_idx on money_items (user_id);

-- "I spent £4.50" and "I did a £22 food shop".
create table money_log (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references profiles (id) on delete cascade,
  kind          money_log_kind not null,
  amount_pence  integer not null check (amount_pence between 1 and 100000000),
  spent_on      date not null,
  created_at    timestamptz not null default now()
);
create index money_log_user_day_idx on money_log (user_id, spent_on);

-- "Rent was due today: had it already left when you checked your balance?"
create table money_confirmations (
  item_id     uuid not null references money_items (id) on delete cascade,
  due_on      date not null,
  user_id     uuid not null default auth.uid() references profiles (id) on delete cascade,
  in_balance  boolean not null,
  primary key (item_id, due_on)
);
create index money_confirmations_user_idx on money_confirmations (user_id);

alter table money_settings       enable row level security;
alter table money_items          enable row level security;
alter table money_log            enable row level security;
alter table money_confirmations  enable row level security;

revoke all on money_settings, money_items, money_log, money_confirmations from anon;

create policy "own money settings" on money_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own money items" on money_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own money log" on money_log for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own money confirmations" on money_confirmations for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and exists (select 1 from money_items i where i.id = item_id and i.user_id = (select auth.uid())));
