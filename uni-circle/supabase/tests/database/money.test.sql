-- =============================================================================
-- "Safe to spend" security tests. Run with:  npm run test:db
-- alice has money data. bob is her friend and in a chat with her. erin is an
-- admin. Nobody but alice may see or touch any of it.
-- =============================================================================
begin;
select plan(20);

create schema tests;
grant usage on schema tests to authenticated, anon;
create function tests.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
end $$;

\set alice '''aaaaaaaa-0000-4000-8000-000000000001'''
\set bob   '''bbbbbbbb-0000-4000-8000-000000000002'''
\set erin  '''eeeeeeee-0000-4000-8000-000000000005'''

insert into universities (name, email_domains) values ('Test University', array['test.ac.uk']);
insert into auth.users (id, email, email_confirmed_at) values
  (:alice, 'alice@test.ac.uk', now()), (:bob, 'bob@test.ac.uk', now()), (:erin, 'erin@test.ac.uk', now());
update profiles set is_admin = true where id = :erin;
insert into friendships (user_a, user_b, status, requested_by) values (:alice, :bob, 'accepted', :alice);
insert into conversations (id, kind, created_by) values ('00000000-0000-4000-8000-0000000000f1', 'direct', :alice);
insert into conversation_members (conversation_id, user_id) values
  ('00000000-0000-4000-8000-0000000000f1', :alice), ('00000000-0000-4000-8000-0000000000f1', :bob);

-- alice fills it in the way the app does: no user_id sent, the database adds it
select tests.login(:alice);
select lives_ok($$ insert into money_settings (balance_pence, balance_on, food_weekly_pence) values (64218, '2027-01-06', 3500) $$,
  'can save her balance');
select lives_ok($$ insert into money_items (id, direction, name, amount_pence, due_on, repeats)
                   values ('00000000-0000-4000-8000-000000000201', 'out', 'Rent', 48000, '2027-01-15', 'month') $$, 'can add rent');
select lives_ok($$ insert into money_log (kind, amount_pence, spent_on) values ('spend', 450, '2027-01-06') $$, 'can log spending');
select lives_ok($$ insert into money_confirmations (item_id, due_on, in_balance)
                   values ('00000000-0000-4000-8000-000000000201', '2027-01-15', true) $$, 'can confirm rent has left');
select is((select balance_pence from money_settings), 64218, 'can read it back');
select throws_ok($$ insert into money_items (direction, name, amount_pence, due_on) values ('out', 'x', -5, '2027-01-15') $$,
  '23514', null, 'a bill can''t be a negative amount');
select throws_ok($$ insert into money_items (direction, name, amount_pence, due_on, repeats, ends_on)
                    values ('out', 'x', 5, '2027-01-15', 'month', '2027-01-01') $$,
  '23514', null, 'a bill can''t stop before it starts');

-- a friend in the same chat sees nothing
select tests.login(:bob);
select is_empty($$ select 1 from money_settings $$, 'friend cannot read her balance');
select is_empty($$ select 1 from money_items $$, 'friend cannot read her bills or income');
select is_empty($$ select 1 from money_log $$, 'friend cannot read her spending');
select is_empty($$ select 1 from money_confirmations $$, 'friend cannot read her confirmations');
select is_empty($$ update money_settings set balance_pence = 0 returning 1 $$, 'friend cannot change her balance');
select is_empty($$ delete from money_items returning 1 $$, 'friend cannot delete her bills');
select throws_ok($$ insert into money_items (user_id, direction, name, amount_pence, due_on)
                    values ('aaaaaaaa-0000-4000-8000-000000000001', 'out', 'x', 5, '2027-01-15') $$,
  '42501', null, 'friend cannot add bills to her account');
select throws_ok($$ insert into money_confirmations (item_id, due_on, in_balance)
                    values ('00000000-0000-4000-8000-000000000201', '2027-02-15', true) $$,
  '42501', null, 'friend cannot answer for her bills');

-- being an admin makes no difference
select tests.login(:erin);
select is_empty($$ select 1 from money_settings $$, 'admin cannot read her balance');
select is_empty($$ select 1 from money_items $$, 'admin cannot read her bills or income');
select is_empty($$ select 1 from money_log $$, 'admin cannot read her spending');

select tests.login_anon();
select throws_ok($$ select 1 from money_settings $$, '42501', null, 'signed-out visitors cannot read balances');
select throws_ok($$ select 1 from money_items $$, '42501', null, 'signed-out visitors cannot read bills');

reset role;
select * from finish();
rollback;
