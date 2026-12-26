\set ON_ERROR_STOP on
\set QUIET on
set client_min_messages = notice;

create schema test;
grant usage on schema test to public;

create function test.ok(right_now boolean, what text) returns void language plpgsql as $$
begin
  if right_now is not true then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;

create function test.refused(command text, what text) returns void language plpgsql as $$
begin
  begin
    execute command;
  exception when others then
    -- A typing mistake in the test isn't a refusal.
    if sqlstate not in ('42501', '23514', '23505', '23502') then
      raise exception 'FAILED: % (wrong error: %)', what, sqlerrm;
    end if;
    raise notice 'ok: %', what;
    return;
  end;
  raise exception 'FAILED: % (it was allowed)', what;
end $$;

create function test.be(person uuid, nameless boolean default false) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', person, 'is_anonymous', nameless)::text, false);
$$;
grant execute on all functions in schema test to public;

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', false),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', false),
  ('00000000-0000-0000-0000-00000000000c', null, true);

select test.ok(
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  'every table has row level security');

-- Backups
set role authenticated;
select test.be('00000000-0000-0000-0000-00000000000a');
insert into public.backups (user_id, data) values ('00000000-0000-0000-0000-00000000000a', '{"notes": ["mine"]}')
  on conflict (user_id) do update set data = excluded.data;
insert into public.backups (user_id, data) values ('00000000-0000-0000-0000-00000000000a', '{"notes": ["newer"]}')
  on conflict (user_id) do update set data = excluded.data;
select test.ok((select data ->> 'notes' from public.backups) = '["newer"]', 'a person can save and replace their backup');
select test.refused($$insert into public.backups (user_id, data) values ('00000000-0000-0000-0000-00000000000b', '{}')$$,
  'nobody can save a backup as someone else');
select test.refused($$update public.backups set user_id = '00000000-0000-0000-0000-00000000000b'$$,
  'nobody can hand their backup to someone else');
select test.refused($$update public.backups set data = '[]'$$, 'a backup must be the right shape');
select test.refused($$update public.backups set data = jsonb_build_object('x', repeat('x', 1000001))$$, 'a backup has a size limit');

select test.be('00000000-0000-0000-0000-00000000000b');
select test.ok((select count(*) from public.backups) = 0, 'nobody can see someone else’s backup');
update public.backups set data = '{"taken": true}';
delete from public.backups;
select test.be('00000000-0000-0000-0000-00000000000a');
select test.ok((select data ->> 'notes' from public.backups) = '["newer"]', 'nobody can change or delete someone else’s backup');

select test.be('00000000-0000-0000-0000-00000000000c', true);
select test.refused($$insert into public.backups (user_id, data) values ('00000000-0000-0000-0000-00000000000c', '{}')$$,
  'a nameless account can’t keep a backup it could never get back');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000b"}', false);
select test.refused($$insert into public.backups (user_id, data) values ('00000000-0000-0000-0000-00000000000b', '{}')$$,
  'a sign-in that doesn’t say either way can’t keep one');

set role anon;
select set_config('request.jwt.claims', '', false);
select test.refused('select * from public.backups', 'backups are closed to anyone not signed in');

-- Counting questions
set role authenticated;
select test.be('00000000-0000-0000-0000-00000000000a');
select test.refused('select * from public.ai_usage', 'the app can’t read the counts');
select test.refused('update public.ai_usage set used = 0', 'the app can’t reset the counts');
select test.refused('select * from public.ai_days', 'the app can’t read what it all costs');
select test.refused($$select public.take_turn('00000000-0000-0000-0000-00000000000a', 999, 999, 999)$$, 'the app can’t choose its own limit');
select test.refused($$select public.finish_turn('00000000-0000-0000-0000-00000000000a', 0, false)$$, 'the app can’t hand questions back');

set role service_role;
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-00000000000a';
  b constant uuid := '00000000-0000-0000-0000-00000000000b';
begin
  for i in 1..3 loop
    perform test.ok(public.take_turn(a, 3, 1000, 5000) = 'ok', 'question ' || i || ' of 3 is allowed');
  end loop;
  perform test.ok(public.take_turn(a, 3, 1000, 5000) = 'limit', 'the fourth is not');
  perform test.ok(public.take_turn(b, 3, 1000, 5000) = 'ok', 'someone else still has theirs');
  perform public.finish_turn(a, 0, false);
  perform test.ok(public.take_turn(a, 3, 1000, 5000) = 'ok', 'a question that got no answer is handed back');
  perform public.finish_turn(b, 1000, true);
  perform test.ok(public.take_turn(b, 3, 1000, 5000) = 'month', 'the monthly cost limit works');
  perform public.finish_turn(a, 4000, true);
  perform test.ok(public.take_turn(a, 99, 99999, 5000) = 'busy', 'the daily limit for everyone works');
end $$;
reset role;
insert into public.ai_usage (person, day, used, micros)
  values ('00000000-0000-0000-0000-00000000000c', current_date - 70, 3, 999999999);
set role service_role;
select test.ok(public.take_turn('00000000-0000-0000-0000-00000000000c', 3, 1000, 999999) = 'ok', 'an old month’s cost doesn’t count');
reset role;
select test.ok((select count(*) from public.ai_usage where person = '00000000-0000-0000-0000-00000000000c') = 1, 'old counts are deleted');

-- Scam alerts
create function test.alert(name text, body text, author text, day text) returns text language sql as $$
  select format('insert into public.scam_alerts values (%L, %L, %L, %L, %L, %L, %L, %L, %L)',
    name, 'Parcel texts', body, '{They ask for a small fee.}', '{Delete the text.}', 'reportFraud', 'December 2026', author, day);
$$;
do $$ begin
  execute test.alert('parcels', 'A text says your parcel is waiting and asks for a fee.', 'J. Smith', '2026-01-07 09:00+00');
  execute test.alert('next-week', 'A text says your parcel is waiting and asks for a fee.', 'J. Smith', '2026-01-12 09:00+00');
  execute test.alert('waiting', 'A text says your parcel is waiting and asks for a fee.', 'J. Smith', '2999-01-07 09:00+00');
  execute test.alert('draft', 'A text says your parcel is waiting and asks for a fee.', 'J. Smith', null);
end $$;
select test.refused(test.alert('two', 'A text says your parcel is waiting and asks for a fee.', 'J. Smith', '2026-01-11 22:00+00'), 'only one alert a week');
select test.refused(test.alert('nobody', 'A text says your parcel is waiting and asks for a fee.', null, null), 'an alert needs an author');
select test.refused(test.alert('robot', 'A text says your parcel is waiting and asks for a fee.', 'Claude AI', null), 'the author can’t be an AI');
select test.refused(test.alert('link', 'Find out more at https://example.com about this.', 'J. Smith', null), 'an alert can’t have a link');
select test.refused(test.alert('site', 'Find out more at actionfraud.police.uk today.', 'J. Smith', null), 'an alert can’t name a website');
select test.refused($$update public.scam_alerts set kind = 'trickiest' where id = 'draft'$$, 'the trickiest scams have to say why');
select test.refused($$update public.scam_alerts set why = 'Read more at example.com today.' where id = 'draft'$$, 'the reason can’t have a link');
insert into public.scam_alerts (id, title, happening, spot, todo, source, source_date, written_by, published, kind, why)
  values ('tricky', 'A copied voice', 'Someone rings and sounds like your family.', '{They rush you.}', '{Hang up.}', 'ageUkScams',
    'August 2026', 'J. Smith', '2026-01-08 09:00+00', 'trickiest', 'The voice can sound exactly right.');
set role anon;
select test.ok((select array_agg(id order by id) from public.scam_alerts) = '{next-week,parcels,tricky}', 'only published alerts are seen');
select test.refused($$delete from public.scam_alerts$$, 'nobody can delete alerts from the app');
set role authenticated;
select test.refused($$update public.scam_alerts set title = 'Changed'$$, 'nobody can change alerts from the app');

-- Deleting everything
set role anon;
select set_config('request.jwt.claims', '', false);
select test.refused('select public.delete_my_account()', 'you have to be signed in to delete an account');
set role authenticated;
select test.be('00000000-0000-0000-0000-00000000000a');
select public.delete_my_account();
reset role;
select test.ok(
  not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a')
  and not exists (select 1 from public.backups where user_id = '00000000-0000-0000-0000-00000000000a')
  and not exists (select 1 from public.ai_usage where person = '00000000-0000-0000-0000-00000000000a'),
  'deleting an account takes the backup and the count with it');
select test.ok((select count(*) from auth.users) = 2, 'and leaves everyone else alone');
