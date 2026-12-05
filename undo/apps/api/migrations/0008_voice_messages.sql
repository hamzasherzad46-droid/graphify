-- Phase 3: voice messages.
--
-- A voice message is a message of kind 'voice' with an empty body. The server rewrites every
-- recording as a plain 16 kHz mono WAV file (so nothing but the sound itself is stored) under
-- chat/<conversation>/, and keeps its length and a small waveform for the player. Like text, voice
-- messages are delivered straight away; reports copy them into the evidence.

alter table messages drop constraint messages_kind_check;
alter table messages add constraint messages_kind_check check (kind in ('text', 'image', 'voice'));
alter table messages drop constraint messages_body_check;
alter table messages add constraint messages_body_check
  check ((kind = 'text' and char_length(body) between 1 and 2000) or (kind in ('image', 'voice') and body = ''));

create table message_voice (
  message_id       bigint primary key references messages(id) on delete cascade,
  conversation_id  uuid not null references conversations(id) on delete cascade,
  sender_id        uuid references users(id) on delete set null,
  storage_key      text not null unique,
  duration_ms      integer not null check (duration_ms between 1 and 60000),
  -- Loudness of the recording in equal slices, 0 to 100, drawn as the waveform.
  peaks            smallint[] not null,
  sha256           bytea not null,
  created_at       timestamptz not null default now()
);
create index message_voice_conversation on message_voice (conversation_id);

-- However a voice message's row is removed (unmatch, block, account deletion), its file is queued
-- for deletion in the same transaction, like chat photos.
create function queue_message_voice_file() returns trigger language plpgsql as $$
begin
  insert into media_deletions (storage_key) values (old.storage_key) on conflict do nothing;
  return old;
end;
$$;
create trigger message_voice_queue_file after delete on message_voice
  for each row execute function queue_message_voice_file();

-- Each member decides whether matches can send them voice messages.
alter table privacy_settings add column voice_messages boolean not null default true;
