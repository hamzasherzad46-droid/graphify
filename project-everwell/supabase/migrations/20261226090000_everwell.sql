-- Everwell's server keeps very little: a count of questions, a backup if someone asks for one,
-- and the scam alerts everyone sees. Every table has row level security.

-- 1. How many questions each person has asked. Never what they asked.
create table public.ai_usage (
  person uuid not null references auth.users (id) on delete cascade,
  day date not null,
  used integer not null default 0 check (used >= 0),
  micros bigint not null default 0 check (micros >= 0),
  primary key (person, day)
);

-- What everyone together has cost each day. Nothing here points to a person.
create table public.ai_days (
  day date primary key,
  micros bigint not null default 0 check (micros >= 0)
);

alter table public.ai_usage enable row level security;
alter table public.ai_days enable row level security;
revoke all on public.ai_usage, public.ai_days from public, anon, authenticated;

create function public.take_turn(p_person uuid, p_daily integer, p_month_micros bigint, p_everyone_micros bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'Europe/London')::date;
  counted integer;
begin
  if coalesce((select d.micros from public.ai_days d where d.day = today), 0) >= p_everyone_micros then
    return 'busy';
  end if;

  if coalesce((
    select sum(u.micros) from public.ai_usage u
    where u.person = p_person and u.day >= date_trunc('month', today)::date
  ), 0) >= p_month_micros then
    return 'month';
  end if;

  -- One statement, so two questions at once can't both take the last turn.
  insert into public.ai_usage as u (person, day, used)
  values (p_person, today, 1)
  on conflict (person, day) do update set used = u.used + 1 where u.used < p_daily
  returning u.used into counted;
  if counted is null then
    return 'limit';
  end if;

  -- Counts are only needed for this month.
  delete from public.ai_usage u where u.person = p_person and u.day < date_trunc('month', today)::date;
  return 'ok';
end;
$$;

create function public.finish_turn(p_person uuid, p_micros bigint, p_answered boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'Europe/London')::date;
begin
  update public.ai_usage u
  set micros = u.micros + greatest(p_micros, 0),
      used = case when p_answered then u.used else greatest(u.used - 1, 0) end
  where u.person = p_person
    and u.day = (select max(l.day) from public.ai_usage l where l.person = p_person);

  if p_micros > 0 then
    insert into public.ai_days as d (day, micros) values (today, p_micros)
    on conflict (day) do update set micros = d.micros + excluded.micros;
  end if;
end;
$$;

-- Supabase lets the app call new functions unless told otherwise.
revoke all on function public.take_turn(uuid, integer, bigint, bigint) from public, anon, authenticated;
revoke all on function public.finish_turn(uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.take_turn(uuid, integer, bigint, bigint) to service_role;
grant execute on function public.finish_turn(uuid, bigint, boolean) to service_role;

-- 2. Backup. Words only, and only for someone who has confirmed an email address.
create table public.backups (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 1000000),
  updated_at timestamptz not null default now()
);

alter table public.backups enable row level security;
revoke all on public.backups from public, anon, authenticated;
grant select, insert, update, delete on public.backups to authenticated;

create policy "People see only their own backup" on public.backups
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People save only their own backup" on public.backups
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "People change only their own backup" on public.backups
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "People delete only their own backup" on public.backups
  for delete to authenticated using (user_id = (select auth.uid()));
create policy "A backup needs a confirmed email address" on public.backups
  as restrictive for insert to authenticated
  with check (((select auth.jwt()) ->> 'is_anonymous')::boolean is false);

-- 3. Scam alerts, written by a person from an official source.
create table public.scam_alerts (
  id text primary key check (id ~ '^[a-z0-9-]{3,60}$'),
  title text not null check (length(title) between 3 and 80),
  happening text not null check (length(happening) between 20 and 600),
  spot text[] not null check (cardinality(spot) between 1 and 6),
  todo text[] not null check (cardinality(todo) between 1 and 6),
  source text not null check (source in ('reportFraud', 'ageUkScams', 'which', 'tradingStandards')),
  source_date text not null check (length(source_date) between 4 and 40),
  written_by text not null check (length(trim(written_by)) >= 3 and written_by !~* '\m(?:ai|claude|chatgpt|gemini|copilot)\M'),
  -- Empty until it's ready. A date in the future waits until then.
  published timestamptz,
  -- New, or one of the scams that fool careful people. Those have to say why.
  kind text not null default 'latest' check (kind in ('latest', 'trickiest')),
  why text check (length(why) between 10 and 200),
  constraint trickiest_says_why check (kind = 'latest' or why is not null),
  -- Nothing in an alert should ever look like something to press.
  constraint no_links check (
    title || ' ' || happening || ' ' || coalesce(why, '') || ' ' || array_to_string(spot, ' ', '') || ' ' || array_to_string(todo, ' ', '')
      !~* '(?:https?://|www\.|\m[a-z0-9-]+\.(?:com|co\.uk|org|net|gov\.uk|police\.uk|info|link)\M)'
  )
);

-- No more than one new alert a week, Monday to Sunday.
create unique index one_alert_a_week on public.scam_alerts (date_trunc('week', published at time zone 'Europe/London'))
  where published is not null and kind = 'latest';

alter table public.scam_alerts enable row level security;
revoke all on public.scam_alerts from public, anon, authenticated;
grant select on public.scam_alerts to anon, authenticated;
create policy "Everyone sees published alerts" on public.scam_alerts
  for select to anon, authenticated using (published <= now());

-- 4. One button deletes everything. The count and the backup go with the account.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
