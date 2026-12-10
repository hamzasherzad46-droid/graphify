-- Dating section, phase 2: Voice First.
--
-- The voice message setting becomes one choice of three, so it can't contradict a separate Voice
-- First switch:
--   off          nobody can send you voice notes
--   on           matches can, once you've written to them (as before)
--   voice_first  a new match can only send you a voice note (5 to 60 seconds) until you reply;
--                after your reply, text, photos and voice notes all work
-- Everyone keeps what they chose: true becomes 'on', false becomes 'off'.

alter table privacy_settings alter column voice_messages drop default;
alter table privacy_settings
  alter column voice_messages type text using case when voice_messages then 'on' else 'off' end;
alter table privacy_settings alter column voice_messages set default 'on';
alter table privacy_settings
  add constraint privacy_settings_voice_messages_check check (voice_messages in ('off', 'on', 'voice_first'));
