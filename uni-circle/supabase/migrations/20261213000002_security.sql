-- =============================================================================
-- Uni Circle: who can see and change what (row-level security)
--
-- The rule of thumb: every row belongs to one person. Other people can only
-- reach it through (a) a `shares` row aimed at them or a chat they're in, or
-- (b) a chat they're both members of. Blocks hide people from each other in
-- both directions. Under-18s can only be messaged by friends and never show
-- up in classmate discovery.
--
-- Helper functions live in a `private` schema, which the app's API does not
-- expose, so nobody can call them directly from the app.
-- =============================================================================

create schema if not exists private;
grant usage on schema private to authenticated, anon;

-- -----------------------------------------------------------------------------
-- Helper functions
-- `security definer` lets a helper look across tables the caller can't read
-- (e.g. "is this person blocked?") while only ever returning true/false.
-- -----------------------------------------------------------------------------

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

create function private.my_uni() returns uuid
language sql stable security definer set search_path = '' as $$
  select uni_id from public.profiles where id = auth.uid();
$$;

-- Safe side: anyone who *might* still be 17 this year counts as under 18,
-- and so does anyone who hasn't given a birth year yet.
create function private.is_under_18(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select extract(year from now())::int - birth_year <= 18
       from public.profiles where id = p_user),
    true);
$$;

create function private.is_blocked_between(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = p_a and blocked_id = p_b)
       or (blocker_id = p_b and blocked_id = p_a));
$$;

create function private.are_friends(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships
    where user_a = least(p_a, p_b) and user_b = greatest(p_a, p_b)
      and status = 'accepted');
$$;

create function private.is_member(p_conversation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation and user_id = auth.uid());
$$;

-- Can the current user see another person's name/course/year?
create function private.can_see_profile(p_target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_target = auth.uid()
    or (
      not private.is_blocked_between(auth.uid(), p_target)
      and (
        -- friends, or a friend request either way
        exists (select 1 from public.friendships
                where user_a = least(auth.uid(), p_target)
                  and user_b = greatest(auth.uid(), p_target))
        -- in a chat together
        or exists (select 1
                   from public.conversation_members me
                   join public.conversation_members them
                     on them.conversation_id = me.conversation_id
                   where me.user_id = auth.uid() and them.user_id = p_target)
        -- classmates (share a module), unless the target is under 18
        or (not private.is_under_18(p_target)
            and exists (select 1
                        from public.enrolments me
                        join public.enrolments them on them.module_id = me.module_id
                        where me.user_id = auth.uid() and them.user_id = p_target))
      )
    );
$$;

-- Has this recording's notes / quiz deck been shared with the current user?
create function private.can_view_shared(p_type public.share_item_type, p_recording uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shares s
    where s.item_type = p_type
      and s.item_id = p_recording
      and not private.is_blocked_between(s.owner_id, auth.uid())
      and ((s.target_type = 'user' and s.target_id = auth.uid())
        or (s.target_type = 'conversation' and private.is_member(s.target_id))));
$$;

-- May the current user post in this chat? Must be a member. In a 1:1 chat,
-- the two people must not have blocked each other, and if either is under 18
-- they must be friends.
create function private.can_post(p_conversation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_member(p_conversation)
    and not exists (
      select 1
      from public.conversations c
      join public.conversation_members other
        on other.conversation_id = c.id and other.user_id <> auth.uid()
      where c.id = p_conversation
        and c.kind = 'direct'
        and (private.is_blocked_between(auth.uid(), other.user_id)
             or ((private.is_under_18(other.user_id) or private.is_under_18(auth.uid()))
                 and not private.are_friends(auth.uid(), other.user_id))));
$$;

-- Does this email's domain belong to one of these universities?
-- Matches the exact domain or any subdomain (student.ucl.ac.uk → ucl.ac.uk).
create function private.email_domain_matches(p_email text, p_domains text[]) returns boolean
language sql immutable set search_path = '' as $$
  select exists (
    select 1 from unnest(p_domains) d
    where lower(split_part(p_email, '@', 2)) = d
       or lower(split_part(p_email, '@', 2)) like '%.' || d);
$$;

grant execute on all functions in schema private to authenticated;

-- -----------------------------------------------------------------------------
-- Sign-up: only university emails, and every new account gets a profile
-- -----------------------------------------------------------------------------

-- The sign-in screen calls this first, so it can say "that's not a uni email"
-- before sending a code.
create function public.universities_for_email(p_email text)
returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select u.id, u.name from public.universities u
  where private.email_domain_matches(p_email, u.email_domains)
  order by u.name;
$$;
grant execute on function public.universities_for_email(text) to anon, authenticated;

-- Runs inside Supabase Auth whenever an account is created. Raising an error
-- here stops the account being created at all, even if someone skips the app.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_unis uuid[];
begin
  select array_agg(u.id) into v_unis
  from public.universities u
  where private.email_domain_matches(new.email, u.email_domains);

  if v_unis is null then
    raise exception 'Uni Circle needs a UK university email address'
      using errcode = 'P0001';
  end if;

  insert into public.profiles (id, uni_id, verified_at)
  values (new.id,
          case when cardinality(v_unis) = 1 then v_unis[1] end,  -- auto-pick if unambiguous
          new.email_confirmed_at);
  insert into public.notification_prefs (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- When the 6-digit code is confirmed, mark the profile as verified.
create function private.handle_user_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set verified_at = new.email_confirmed_at where id = new.id;
  return new;
end $$;

create trigger on_auth_user_confirmed
  after update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function private.handle_user_confirmed();

-- Protects profile fields people shouldn't be able to fake.
create function private.guard_profile_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) is distinct from 'authenticated' then
    return new;  -- server-side code (service role) may change anything
  end if;
  -- Birth year is set once during onboarding. Stops an under-18 "ageing up".
  if old.birth_year is not null and new.birth_year is distinct from old.birth_year then
    raise exception 'Birth year can''t be changed. Contact support if it''s wrong.';
  end if;
  -- University must match the email you signed up with.
  if new.uni_id is distinct from old.uni_id and not exists (
       select 1 from public.universities u, auth.users au
       where u.id = new.uni_id and au.id = new.id
         and private.email_domain_matches(au.email, u.email_domains)) then
    raise exception 'That university doesn''t match your email address';
  end if;
  return new;
end $$;

create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile_update();

-- -----------------------------------------------------------------------------
-- Column-level limits: what the app may write, column by column.
-- Supabase grants everything by default; we narrow it.
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.profiles from authenticated, anon;
grant update (uni_id, display_name, course, year, birth_year) on public.profiles to authenticated;

revoke update on public.recordings from authenticated;
grant update (title, event_id) on public.recordings to authenticated;

revoke update on public.friendships from authenticated;
grant update (status) on public.friendships to authenticated;

revoke update on public.conversations from authenticated;
grant update (title) on public.conversations to authenticated;

revoke update on public.conversation_members from authenticated;
grant update (muted_until, last_read_at) on public.conversation_members to authenticated;

revoke update on public.messages from authenticated;
grant update (deleted_at) on public.messages to authenticated;

revoke update on public.reports from authenticated;
grant update (status, reviewed_at, reviewed_by) on public.reports to authenticated;

-- Written only by Edge Functions (service role):
revoke insert, update, delete on public.transcripts, public.lecture_notes,
  public.study_items, public.tutor_messages from authenticated;
-- Created only through the social functions in stage 8:
revoke insert, delete on public.conversations from authenticated;
revoke insert on public.conversation_members from authenticated;
-- Reference data:
revoke insert, update, delete on public.universities from authenticated, anon;

-- The signed-out app can only see the universities list.
revoke all on all tables in schema public from anon;
grant select on public.universities to anon;

-- -----------------------------------------------------------------------------
-- Policies
-- -----------------------------------------------------------------------------

-- universities: public list
create policy "anyone can read universities" on universities
  for select to anon, authenticated using (true);

-- profiles: your own row only (others see a safe subset via profile_cards)
create policy "read own profile" on profiles
  for select to authenticated using (id = (select auth.uid()) or private.is_admin());
create policy "update own profile" on profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- modules: the catalogue for your own university
create policy "read modules at my uni" on modules
  for select to authenticated using (uni_id = private.my_uni());
create policy "add modules at my uni" on modules
  for insert to authenticated
  with check (uni_id = private.my_uni() and created_by = (select auth.uid()));

-- Tables that belong entirely to one person
create policy "own enrolments" on enrolments for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and exists (select 1 from modules m where m.id = module_id and m.uni_id = private.my_uni()));

create policy "own timetable sources" on timetable_sources for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own events" on events for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own assignments" on assignments for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own assessments" on assessments for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own focus sessions" on focus_sessions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own notification prefs" on notification_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own push tokens" on push_tokens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own assignment tasks" on assignment_tasks for all to authenticated
  using (exists (select 1 from assignments a where a.id = assignment_id and a.user_id = (select auth.uid())))
  with check (exists (select 1 from assignments a where a.id = assignment_id and a.user_id = (select auth.uid())));

-- recordings: own only. Audio is never shared.
create policy "read own recordings" on recordings for select to authenticated
  using (user_id = (select auth.uid()));
create policy "add own recordings" on recordings for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from enrolments e
                          where e.user_id = (select auth.uid()) and e.module_id = recordings.module_id));
create policy "edit own recordings" on recordings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own recordings" on recordings for delete to authenticated
  using (user_id = (select auth.uid()));

-- transcripts: own only, never shared
create policy "read own transcripts" on transcripts for select to authenticated
  using (exists (select 1 from recordings r where r.id = recording_id and r.user_id = (select auth.uid())));

-- lecture notes: own, or shared with me
create policy "read own or shared notes" on lecture_notes for select to authenticated
  using (exists (select 1 from recordings r where r.id = recording_id and r.user_id = (select auth.uid()))
         or private.can_view_shared('lecture_notes', recording_id));

-- quiz questions & flashcards: own, or deck shared with me
create policy "read own or shared study items" on study_items for select to authenticated
  using (user_id = (select auth.uid()) or private.can_view_shared('quiz_deck', recording_id));

create policy "read own attempts" on study_attempts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "record own attempts" on study_attempts for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from study_items s where s.id = study_item_id));  -- must be visible to me

create policy "read own tutor chat" on tutor_messages for select to authenticated
  using (user_id = (select auth.uid()));
create policy "clear own tutor chat" on tutor_messages for delete to authenticated
  using (user_id = (select auth.uid()));
grant delete on public.tutor_messages to authenticated;

-- friendships
create policy "see my friendships" on friendships for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
create policy "send friend request" on friendships for insert to authenticated
  with check (requested_by = (select auth.uid())
              and (select auth.uid()) in (user_a, user_b)
              and status = 'pending'
              and private.can_see_profile(case when user_a = (select auth.uid()) then user_b else user_a end));
create policy "accept friend request" on friendships for update to authenticated
  using ((select auth.uid()) in (user_a, user_b) and requested_by <> (select auth.uid()))
  with check (status = 'accepted');
create policy "remove friend or request" on friendships for delete to authenticated
  using ((select auth.uid()) in (user_a, user_b));

create function private.friendship_accepted() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'accepted' and old.status <> 'accepted' then
    new.accepted_at := now();
  end if;
  return new;
end $$;
create trigger friendships_accepted before update on public.friendships
  for each row execute function private.friendship_accepted();

-- blocks
create policy "see my blocks" on blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
create policy "block someone" on blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));
create policy "unblock someone" on blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

-- Blocking someone also ends any friendship or pending request.
create function private.block_side_effects() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friendships
  where user_a = least(new.blocker_id, new.blocked_id)
    and user_b = greatest(new.blocker_id, new.blocked_id);
  return new;
end $$;
create trigger blocks_side_effects after insert on public.blocks
  for each row execute function private.block_side_effects();

-- chats
create policy "see my conversations" on conversations for select to authenticated
  using (private.is_member(id));
create policy "admins rename conversations" on conversations for update to authenticated
  using (exists (select 1 from conversation_members m
                 where m.conversation_id = conversations.id and m.user_id = (select auth.uid())
                   and m.role in ('owner', 'admin')));

create policy "see fellow members" on conversation_members for select to authenticated
  using (private.is_member(conversation_id)
         and not private.is_blocked_between((select auth.uid()), user_id));
create policy "update my membership" on conversation_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "leave a conversation" on conversation_members for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "read messages in my chats" on messages for select to authenticated
  using (private.is_member(conversation_id)
         and (sender_id is null or not private.is_blocked_between((select auth.uid()), sender_id)));
create policy "send messages" on messages for insert to authenticated
  with check (sender_id = (select auth.uid())
              and deleted_at is null
              and private.can_post(conversation_id));
create policy "delete my messages" on messages for update to authenticated
  using (sender_id = (select auth.uid())) with check (sender_id = (select auth.uid()));

-- Deleting a message wipes its content; it can't be undeleted.
create function private.message_delete_wipes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.deleted_at is not null then
    raise exception 'Message already deleted';
  end if;
  if new.deleted_at is not null then
    new.body := null;
    new.attachment_path := null;
    new.shared_item := null;
  end if;
  return new;
end $$;
create trigger messages_delete_wipes before update on public.messages
  for each row execute function private.message_delete_wipes();

create function private.touch_conversation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end $$;
create trigger messages_touch_conversation after insert on public.messages
  for each row execute function private.touch_conversation();

-- shares
create policy "see shares for me" on shares for select to authenticated
  using (owner_id = (select auth.uid())
         or (not private.is_blocked_between(owner_id, (select auth.uid()))
             and ((target_type = 'user' and target_id = (select auth.uid()))
                  or (target_type = 'conversation' and private.is_member(target_id)))));
create policy "share my own items" on shares for insert to authenticated
  with check (owner_id = (select auth.uid())
              and exists (select 1 from recordings r where r.id = item_id and r.user_id = (select auth.uid()))
              and ((target_type = 'user' and private.are_friends((select auth.uid()), target_id)
                    and not private.is_blocked_between((select auth.uid()), target_id))
                   or (target_type = 'conversation' and private.can_post(target_id))));
create policy "unshare" on shares for delete to authenticated
  using (owner_id = (select auth.uid()));

-- study group sessions
create policy "see sessions in my chats" on study_sessions for select to authenticated
  using (private.is_member(conversation_id));
create policy "plan a session" on study_sessions for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_member(conversation_id));
create policy "edit my sessions" on study_sessions for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy "cancel my sessions" on study_sessions for delete to authenticated
  using (created_by = (select auth.uid()));

-- reports
create policy "file a report" on reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and status = 'open'
              and reviewed_at is null and reviewed_by is null);
create policy "see my reports, admins see all" on reports for select to authenticated
  using (reporter_id = (select auth.uid()) or private.is_admin());
create policy "admins review reports" on reports for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- -----------------------------------------------------------------------------
-- profile_cards: the only way to see someone else. Name, course and year,
-- never birth year or email. Rows filtered by can_see_profile().
-- -----------------------------------------------------------------------------
create view public.profile_cards as
  select p.id, p.display_name, p.course, p.year, p.uni_id
  from public.profiles p
  where p.display_name is not null and private.can_see_profile(p.id);
revoke all on public.profile_cards from anon;
grant select on public.profile_cards to authenticated;

-- -----------------------------------------------------------------------------
-- File storage: private buckets, one folder per user (<bucket>/<user_id>/...)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('audio',       'audio',       false, null, array['audio/*']),
  ('briefs',      'briefs',      false, 20971520, array[
     'application/pdf',
     'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  -- Chat files: <user_id>/<conversation_id>/<file>. Text/documents only, no photos or video.
  ('attachments', 'attachments', false, 20971520, array[
     'application/pdf', 'text/plain', 'text/csv',
     'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
     'application/vnd.openxmlformats-officedocument.presentationml.presentation',
     'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);

-- Chat files live at attachments/<uploader_id>/<conversation_id>/<file>.
-- Fellow members can read them unless uploader and reader have blocked each other.
create function private.can_read_chat_file(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_parts text[] := storage.foldername(p_name);
  v_uuid  constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if cardinality(v_parts) < 2 or v_parts[1] !~ v_uuid or v_parts[2] !~ v_uuid then
    return false;
  end if;
  return private.is_member(v_parts[2]::uuid)
     and not private.is_blocked_between(auth.uid(), v_parts[1]::uuid);
end $$;
grant execute on function private.can_read_chat_file(text) to authenticated;

create policy "own folder: read" on storage.objects for select to authenticated
  using (bucket_id in ('audio', 'briefs', 'attachments')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own folder: upload" on storage.objects for insert to authenticated
  with check (bucket_id in ('audio', 'briefs', 'attachments')
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own folder: update" on storage.objects for update to authenticated
  using (bucket_id in ('audio', 'briefs', 'attachments')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own folder: delete" on storage.objects for delete to authenticated
  using (bucket_id in ('audio', 'briefs', 'attachments')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "chat files: members read" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and private.can_read_chat_file(name));

-- -----------------------------------------------------------------------------
-- Realtime: live chat. Realtime respects the policies above.
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table public.messages;
