-- Dating section, phase 2: Soundtrack.
--
-- Up to six songs on a profile, picked in the app from Apple's iTunes Search API. Only what the
-- app needs to show and play each song is kept: Apple's ids, the names, and links to Apple's
-- cover art, its 30-second preview clip and the song's Apple Music page. No audio is stored, and
-- the API checks every link points at Apple before saving.

create table profile_songs (
  user_id          uuid not null references profiles(user_id) on delete cascade,
  position         smallint not null check (position between 0 and 5),
  track_id         bigint not null check (track_id > 0),
  artist_id        bigint check (artist_id > 0),
  title            text not null check (char_length(title) between 1 and 300),
  artist           text not null check (char_length(artist) between 1 and 300),
  album            text check (char_length(album) between 1 and 300),
  genre            text check (char_length(genre) between 1 and 80),
  artwork_url      text not null check (artwork_url like 'https://%' and char_length(artwork_url) <= 1000),
  preview_url      text not null check (preview_url like 'https://%' and char_length(preview_url) <= 1000),
  apple_music_url  text not null check (apple_music_url like 'https://%' and char_length(apple_music_url) <= 1000),
  created_at       timestamptz not null default now(),
  primary key (user_id, position),
  unique (user_id, track_id)
);
