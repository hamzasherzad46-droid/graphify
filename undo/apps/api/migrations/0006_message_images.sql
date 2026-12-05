-- Phase 2, M9: photos in chat.
--
-- A photo is a message of kind 'image' with an empty body. The image itself is re-encoded (all
-- metadata removed) and kept in media storage under chat/<conversation>/; the row below records
-- where, and whether moderation has approved it. Until it is approved, only the sender can open it.

alter table messages add column kind text not null default 'text' check (kind in ('text', 'image'));
alter table messages drop constraint messages_body_check;
alter table messages add constraint messages_body_check
  check ((kind = 'text' and char_length(body) between 1 and 2000) or (kind = 'image' and body = ''));

create table message_images (
  message_id         bigint primary key references messages(id) on delete cascade,
  conversation_id    uuid not null references conversations(id) on delete cascade,
  sender_id          uuid references users(id) on delete set null,
  storage_key        text not null unique,
  -- A tiny, heavily blurred copy, shown before the recipient chooses to view the photo.
  preview_key        text not null unique,
  width              integer not null check (width > 0),
  height             integer not null check (height > 0),
  sha256             bytea not null,
  moderation_status  moderation_status not null default 'pending',
  rejection_reason   text,
  created_at         timestamptz not null default now(),
  reviewed_at        timestamptz
);
create index message_images_pending on message_images (created_at) where moderation_status = 'pending';
create index message_images_conversation on message_images (conversation_id);

-- Moderators decide on chat photos the same way as profile photos.
alter table moderation_actions drop constraint moderation_actions_action_check;
alter table moderation_actions add constraint moderation_actions_action_check
  check (action in ('warn', 'suspend', 'ban', 'unban', 'approve_photo', 'reject_photo', 'dismiss_report',
                    'approve_chat_photo', 'reject_chat_photo'));
alter table moderation_actions add column message_id bigint;

-- Files whose rows are gone. However a chat photo's row is removed (unmatch, block, account
-- deletion, all by cascade), its files are queued here in the same transaction, and the server
-- deletes them from media storage straight after (and retries every minute until it succeeds).
create table media_deletions (
  storage_key  text primary key,
  queued_at    timestamptz not null default now()
);
create function queue_message_image_files() returns trigger language plpgsql as $$
begin
  insert into media_deletions (storage_key) values (old.storage_key), (old.preview_key) on conflict do nothing;
  return old;
end;
$$;
create trigger message_images_queue_files after delete on message_images
  for each row execute function queue_message_image_files();
