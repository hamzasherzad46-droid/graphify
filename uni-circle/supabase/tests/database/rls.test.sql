-- =============================================================================
-- Row-level security tests. Run with:  npm run test:db
--
-- Cast:
--   alice  - adult, owns all the private data below
--   bob    - adult classmate of alice; they chat 1:1
--   carol  - 16 years old, classmate
--   dave   - adult classmate; has a 1:1 chat with carol but they aren't friends
--   erin   - admin
--   frank  - adult classmate who shares no chat with carol
-- Everything runs inside a transaction and is rolled back at the end.
-- =============================================================================
begin;
select plan(84);

-- ---- helpers ---------------------------------------------------------------
create schema tests;
grant usage on schema tests to authenticated, anon;

-- Pretend to be a signed-in user (what Supabase does for each API request).
create function tests.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
                     json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
end $$;

create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end $$;

-- ---- fixed ids -------------------------------------------------------------
\set alice  '''aaaaaaaa-0000-4000-8000-000000000001'''
\set bob    '''bbbbbbbb-0000-4000-8000-000000000002'''
\set carol  '''cccccccc-0000-4000-8000-000000000003'''
\set dave   '''dddddddd-0000-4000-8000-000000000004'''
\set erin   '''eeeeeeee-0000-4000-8000-000000000005'''
\set frank  '''ffffffff-0000-4000-8000-000000000006'''
\set uni    '''00000000-0000-4000-8000-0000000000a1'''
\set other  '''00000000-0000-4000-8000-0000000000a2'''
\set mod    '''00000000-0000-4000-8000-0000000000b1'''
\set rec    '''00000000-0000-4000-8000-0000000000c1'''
\set event  '''00000000-0000-4000-8000-0000000000d1'''
\set asg    '''00000000-0000-4000-8000-0000000000e1'''
\set c_ab   '''00000000-0000-4000-8000-0000000000f1'''
\set c_dc   '''00000000-0000-4000-8000-0000000000f2'''
\set item   '''00000000-0000-4000-8000-000000000101'''

-- ---- setup (as the database owner, bypassing security) ----------------------
insert into universities (id, name, email_domains) values
  (:uni,   'Test University',  array['test.ac.uk']),
  (:other, 'Other University', array['other.ac.uk']);

insert into auth.users (id, email, email_confirmed_at) values
  (:alice, 'alice@test.ac.uk',         now()),
  (:bob,   'bob@student.test.ac.uk',   now()),
  (:carol, 'carol@test.ac.uk',         now()),
  (:dave,  'dave@test.ac.uk',          now()),
  (:erin,  'erin@test.ac.uk',          now()),
  (:frank, 'frank@test.ac.uk',         now());

update profiles set display_name = 'Alice', birth_year = 2000 where id = :alice;
update profiles set display_name = 'Bob',   birth_year = 2001 where id = :bob;
update profiles set display_name = 'Carol', birth_year = extract(year from now())::int - 16 where id = :carol;
update profiles set display_name = 'Dave',  birth_year = 1999 where id = :dave;
update profiles set display_name = 'Frank', birth_year = 1998 where id = :frank;
update profiles set display_name = 'Erin',  birth_year = 1990, is_admin = true where id = :erin;

insert into modules (id, uni_id, code, title) values (:mod, :uni, 'BIO101', 'Cell Biology');
insert into enrolments (user_id, module_id, recording_permission_at)
  select u, :mod, now() from unnest(array[:alice, :bob, :carol, :dave, :frank]::uuid[]) u;

-- alice's private data
insert into timetable_sources (user_id, ics_url) values (:alice, 'https://example.com/cal.ics');
insert into events (id, user_id, module_id, title, starts_at, ends_at)
  values (:event, :alice, :mod, 'Lecture 1', now() + interval '1 day', now() + interval '1 day 1 hour');
insert into recordings (id, user_id, module_id, title, status, permission_confirmed_at)
  values (:rec, :alice, :mod, 'Lecture 1', 'ready', now());
insert into transcripts (recording_id, text) values (:rec, 'Mitochondria are the powerhouse of the cell.');
insert into lecture_notes (recording_id, summary, notes_md) values (:rec, 'Summary', '# Notes');
insert into study_items (id, user_id, recording_id, type, difficulty, payload)
  values (:item, :alice, :rec, 'quiz_question', 'easy', '{"question":"?"}');
insert into study_attempts (user_id, study_item_id, correct) values (:alice, :item, true);
insert into tutor_messages (user_id, module_id, role, content) values (:alice, :mod, 'user', 'Hi');
insert into assignments (id, user_id, module_id, title) values (:asg, :alice, :mod, 'Essay');
insert into assignment_tasks (assignment_id, title, position) values (:asg, 'Read brief', 1);
insert into assessments (user_id, module_id, name, weight_pct) values (:alice, :mod, 'Exam', 60);
insert into focus_sessions (user_id, planned_min, ends_at) values (:alice, 25, now() + interval '25 minutes');
insert into push_tokens (user_id, token, platform) values (:alice, 'ExponentPushToken[alice]', 'ios');

-- chats: alice<->bob, and dave<->carol (not friends)
insert into conversations (id, kind, created_by) values (:c_ab, 'direct', :alice), (:c_dc, 'direct', :dave);
insert into conversation_members (conversation_id, user_id) values
  (:c_ab, :alice), (:c_ab, :bob), (:c_dc, :dave), (:c_dc, :carol);
insert into messages (conversation_id, sender_id, body) values (:c_ab, :alice, 'Hello Bob');

insert into storage.objects (bucket_id, name, owner) values
  ('audio',       'aaaaaaaa-0000-4000-8000-000000000001/lecture.m4a', :alice),
  ('attachments', 'aaaaaaaa-0000-4000-8000-000000000001/00000000-0000-4000-8000-0000000000f1/notes.pdf', :alice);

insert into reports (reporter_id, target_type, target_id, reason) values (:alice, 'user', :dave, 'Spam');

-- =============================================================================
-- 1. Sign-up rules
-- =============================================================================
select throws_ok(
  $$ insert into auth.users (id, email) values (gen_random_uuid(), 'someone@gmail.com') $$,
  'P0001', null, 'non-university email cannot sign up');
select is((select uni_id from profiles where id = :bob), :uni::uuid,
  'subdomain email (student.test.ac.uk) is matched to its university');
select ok((select verified_at is not null from profiles where id = :alice),
  'confirmed email marks the profile verified');
select is((select count(*)::int from notification_prefs where user_id = :alice), 1,
  'new accounts get default notification settings');

-- =============================================================================
-- 2. Signed-out visitors see only the universities list
-- =============================================================================
select tests.login_anon();
select isnt_empty($$ select 1 from universities $$, 'anon can read universities');
select is((select name from universities_for_email('x@student.test.ac.uk')), 'Test University',
  'anon can look up a university by email');
select is_empty($$ select 1 from universities_for_email('x@gmail.com') $$,
  'gmail matches no university');
select throws_ok($$ select 1 from profiles $$, '42501', null, 'anon cannot read profiles');
select throws_ok($$ select 1 from messages $$, '42501', null, 'anon cannot read messages');
select tests.logout();

-- =============================================================================
-- 3. Bob cannot read any of Alice's private rows
-- =============================================================================
select tests.login(:bob);
select is_empty($$ select 1 from profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'profiles');
select is_empty($$ select 1 from enrolments where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'enrolments');
select is_empty($$ select 1 from timetable_sources where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'timetable_sources');
select is_empty($$ select 1 from events where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'events');
select is_empty($$ select 1 from recordings where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'recordings');
select is_empty($$ select 1 from transcripts $$, 'transcripts');
select is_empty($$ select 1 from lecture_notes $$, 'lecture_notes');
select is_empty($$ select 1 from study_items $$, 'study_items');
select is_empty($$ select 1 from study_attempts $$, 'study_attempts');
select is_empty($$ select 1 from tutor_messages $$, 'tutor_messages');
select is_empty($$ select 1 from assignments $$, 'assignments');
select is_empty($$ select 1 from assignment_tasks $$, 'assignment_tasks');
select is_empty($$ select 1 from assessments $$, 'assessments');
select is_empty($$ select 1 from focus_sessions $$, 'focus_sessions');
select is_empty($$ select 1 from push_tokens $$, 'push_tokens');
select is_empty($$ select 1 from notification_prefs where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'notification_prefs');
select is_empty($$ select 1 from reports $$, 'reports filed by others');
select is_empty($$ select 1 from storage.objects where bucket_id = 'audio' $$, 'audio files');

-- =============================================================================
-- 4. Bob cannot change Alice's rows or pretend to be her
-- =============================================================================
select is_empty($$ update events set title = 'hacked' where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' returning id $$,
  'cannot edit her events');
select is_empty($$ delete from recordings where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' returning id $$,
  'cannot delete her recordings');
select is_empty($$ update assignment_tasks set done = true returning id $$,
  'cannot tick her assignment tasks');
select throws_ok($$ insert into events (user_id, title, starts_at, ends_at)
                    values ('aaaaaaaa-0000-4000-8000-000000000001', 'x', now(), now() + interval '1 hour') $$,
  '42501', null, 'cannot add events to her timetable');
select throws_ok($$ insert into assignment_tasks (assignment_id, title, position)
                    values ('00000000-0000-4000-8000-0000000000e1', 'x', 2) $$,
  '42501', null, 'cannot add tasks to her assignment');
select throws_ok($$ insert into study_attempts (user_id, study_item_id, correct)
                    values ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000101', true) $$,
  '42501', null, 'cannot answer a quiz item that was not shared with him');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('audio', 'aaaaaaaa-0000-4000-8000-000000000001/fake.m4a') $$,
  '42501', null, 'cannot upload into her storage folder');
select throws_ok($$ insert into recordings (user_id, module_id, title, permission_confirmed_at)
                    values ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-4000-8000-0000000000b1', 'x', null) $$,
  '23502', null, 'a recording needs the permission confirmation time');

-- =============================================================================
-- 5. Profile safeguards
-- =============================================================================
select lives_ok($$ update profiles set display_name = 'Bobby' where id = 'bbbbbbbb-0000-4000-8000-000000000002' $$,
  'can edit own display name');
select throws_ok($$ update profiles set is_admin = true where id = 'bbbbbbbb-0000-4000-8000-000000000002' $$,
  '42501', null, 'cannot make himself an admin');
select throws_ok($$ update profiles set verified_at = now() where id = 'bbbbbbbb-0000-4000-8000-000000000002' $$,
  '42501', null, 'cannot fake verification');
select throws_ok($$ update profiles set birth_year = 1980 where id = 'bbbbbbbb-0000-4000-8000-000000000002' $$,
  'P0001', null, 'cannot change birth year once set');
select throws_ok($$ update profiles set uni_id = '00000000-0000-4000-8000-0000000000a2' where id = 'bbbbbbbb-0000-4000-8000-000000000002' $$,
  'P0001', null, 'cannot switch to a university that does not match his email');
select throws_ok($$ insert into modules (uni_id, code, title, created_by)
                    values ('00000000-0000-4000-8000-0000000000a2', 'X1', 'X', 'bbbbbbbb-0000-4000-8000-000000000002') $$,
  '42501', null, 'cannot add modules to another university');

-- =============================================================================
-- 6. Sharing notes and quiz decks
-- =============================================================================
select tests.login(:alice);
select throws_ok($$ insert into shares (owner_id, item_type, item_id, target_type, target_id)
                    values ('aaaaaaaa-0000-4000-8000-000000000001', 'lecture_notes', '00000000-0000-4000-8000-0000000000c1',
                            'user', 'bbbbbbbb-0000-4000-8000-000000000002') $$,
  '42501', null, 'cannot share with someone who is not a friend');

select tests.logout();
insert into friendships (user_a, user_b, status, requested_by) values (:alice, :bob, 'accepted', :alice);

select tests.login(:alice);
select lives_ok($$ insert into shares (owner_id, item_type, item_id, target_type, target_id)
                   values ('aaaaaaaa-0000-4000-8000-000000000001', 'lecture_notes', '00000000-0000-4000-8000-0000000000c1',
                           'user', 'bbbbbbbb-0000-4000-8000-000000000002') $$,
  'can share notes with a friend');

select tests.login(:bob);
select isnt_empty($$ select 1 from lecture_notes $$, 'friend can read shared notes');
select is_empty($$ select 1 from transcripts $$, 'sharing notes does not expose the transcript');
select is_empty($$ select 1 from recordings $$, 'sharing notes does not expose the recording/audio');
select is_empty($$ select 1 from study_items $$, 'sharing notes does not expose the quiz deck');
select throws_ok($$ insert into shares (owner_id, item_type, item_id, target_type, target_id)
                    values ('bbbbbbbb-0000-4000-8000-000000000002', 'lecture_notes', '00000000-0000-4000-8000-0000000000c1',
                            'user', 'dddddddd-0000-4000-8000-000000000004') $$,
  '42501', null, 'cannot re-share someone else''s notes');

select tests.login(:alice);
select lives_ok($$ insert into shares (owner_id, item_type, item_id, target_type, target_id)
                   values ('aaaaaaaa-0000-4000-8000-000000000001', 'quiz_deck', '00000000-0000-4000-8000-0000000000c1',
                           'conversation', '00000000-0000-4000-8000-0000000000f1') $$,
  'can share a quiz deck into a chat she is in');

select tests.login(:bob);
select isnt_empty($$ select 1 from study_items $$, 'chat member can read the shared quiz deck');
select lives_ok($$ insert into study_attempts (user_id, study_item_id, correct)
                   values ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000101', false) $$,
  'chat member can answer the shared quiz');

select tests.login(:dave);
select is_empty($$ select 1 from lecture_notes $$, 'outsider cannot read the shared notes');
select is_empty($$ select 1 from study_items $$, 'outsider cannot read the shared deck');

-- =============================================================================
-- 7. Chats
-- =============================================================================
select tests.login(:bob);
select isnt_empty($$ select 1 from messages where conversation_id = '00000000-0000-4000-8000-0000000000f1' $$,
  'member can read the chat');
select isnt_empty($$ select 1 from storage.objects where bucket_id = 'attachments' $$,
  'member can read files sent in the chat');
select throws_ok($$ insert into messages (conversation_id, sender_id, body)
                    values ('00000000-0000-4000-8000-0000000000f1', 'aaaaaaaa-0000-4000-8000-000000000001', 'fake') $$,
  '42501', null, 'cannot send a message as someone else');
select lives_ok($$ insert into messages (conversation_id, sender_id, body)
                   values ('00000000-0000-4000-8000-0000000000f1', 'bbbbbbbb-0000-4000-8000-000000000002', 'Hi Alice') $$,
  'member can reply');
select throws_ok($$ insert into conversation_members (conversation_id, user_id)
                    values ('00000000-0000-4000-8000-0000000000f2', 'bbbbbbbb-0000-4000-8000-000000000002') $$,
  '42501', null, 'cannot add himself to someone else''s chat');

select tests.login(:dave);
select is_empty($$ select 1 from messages where conversation_id = '00000000-0000-4000-8000-0000000000f1' $$,
  'non-member cannot read messages');
select is_empty($$ select 1 from conversations where id = '00000000-0000-4000-8000-0000000000f1' $$,
  'non-member cannot see the conversation');
select is_empty($$ select 1 from conversation_members where conversation_id = '00000000-0000-4000-8000-0000000000f1' $$,
  'non-member cannot see who is in it');
select is_empty($$ select 1 from storage.objects where bucket_id = 'attachments' $$,
  'non-member cannot read chat files');
select throws_ok($$ insert into messages (conversation_id, sender_id, body)
                    values ('00000000-0000-4000-8000-0000000000f1', 'dddddddd-0000-4000-8000-000000000004', 'hi') $$,
  '42501', null, 'non-member cannot post');

-- =============================================================================
-- 8. Under-18s
-- =============================================================================
select tests.login(:frank);
select is_empty($$ select 1 from profile_cards where id = 'cccccccc-0000-4000-8000-000000000003' $$,
  'under-18 classmate is hidden from discovery');
select isnt_empty($$ select 1 from profile_cards where id = 'bbbbbbbb-0000-4000-8000-000000000002' $$,
  'adult classmate is visible');
select throws_ok($$ insert into friendships (user_a, user_b, requested_by)
                    values ('cccccccc-0000-4000-8000-000000000003', 'ffffffff-0000-4000-8000-000000000006',
                            'ffffffff-0000-4000-8000-000000000006') $$,
  '42501', null, 'stranger cannot send a friend request to an under-18');

select tests.login(:dave);
select throws_ok($$ insert into messages (conversation_id, sender_id, body)
                    values ('00000000-0000-4000-8000-0000000000f2', 'dddddddd-0000-4000-8000-000000000004', 'hi') $$,
  '42501', null, 'non-friend cannot message an under-18');

select tests.login(:carol);
select isnt_empty($$ select 1 from profile_cards where id = 'dddddddd-0000-4000-8000-000000000004' $$,
  'under-18 can still see adult classmates');
select lives_ok($$ insert into friendships (user_a, user_b, requested_by)
                   values ('cccccccc-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000004',
                           'cccccccc-0000-4000-8000-000000000003') $$,
  'under-18 can send a friend request');
select is_empty($$ update friendships set status = 'accepted'
                    where user_a = 'cccccccc-0000-4000-8000-000000000003' returning 1 $$,
  'cannot accept her own request');

select tests.login(:dave);
select isnt_empty($$ update friendships set status = 'accepted'
                     where user_a = 'cccccccc-0000-4000-8000-000000000003' returning 1 $$,
  'the other person can accept');
select lives_ok($$ insert into messages (conversation_id, sender_id, body)
                   values ('00000000-0000-4000-8000-0000000000f2', 'dddddddd-0000-4000-8000-000000000004', 'hi') $$,
  'once friends, they can message');

-- =============================================================================
-- 9. Blocking
-- =============================================================================
select tests.login(:alice);
select lives_ok($$ insert into blocks (blocker_id, blocked_id)
                   values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002') $$,
  'alice blocks bob');

select tests.login(:bob);
select is_empty($$ select 1 from messages where sender_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  'blocked user cannot see her messages');
select throws_ok($$ insert into messages (conversation_id, sender_id, body)
                    values ('00000000-0000-4000-8000-0000000000f1', 'bbbbbbbb-0000-4000-8000-000000000002', 'hey') $$,
  '42501', null, 'blocked user cannot message her');
select is_empty($$ select 1 from lecture_notes $$, 'blocked user loses access to her shared notes');
select is_empty($$ select 1 from study_items $$, 'blocked user loses access to her shared deck');
select is_empty($$ select 1 from storage.objects where bucket_id = 'attachments' $$,
  'blocked user loses access to her chat files');
select is_empty($$ select 1 from profile_cards where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  'blocked user cannot see her profile');
select is_empty($$ select 1 from friendships $$, 'blocking ended the friendship');

select tests.login(:alice);
select is_empty($$ select 1 from messages where sender_id = 'bbbbbbbb-0000-4000-8000-000000000002' $$,
  'blocker no longer sees the blocked user''s messages either');

-- =============================================================================
-- 10. Reports and the admin view
-- =============================================================================
select tests.login(:bob);
select is_empty($$ update reports set status = 'dismissed' returning id $$, 'non-admin cannot review reports');

select tests.login(:erin);
select isnt_empty($$ select 1 from reports $$, 'admin can read all reports');
select isnt_empty($$ update reports set status = 'dismissed', reviewed_at = now(),
                     reviewed_by = 'eeeeeeee-0000-4000-8000-000000000005' returning id $$,
  'admin can review reports');

select tests.logout();
select * from finish();
rollback;
