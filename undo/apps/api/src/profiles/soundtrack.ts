import type { SongDto, SongInput } from '@undo/shared';
import type { Queryable } from '../db';

/**
 * A SQL expression giving the soundtrack of the profile whose user id is `userIdSql`, in order, as
 * a JSON array of songs (empty when there are none). Apple's ids come back as numbers.
 */
export function songsJson(userIdSql: string): string {
  return `coalesce((
    select json_agg(json_build_object(
             'trackId', s.track_id, 'artistId', s.artist_id, 'title', s.title, 'artist', s.artist,
             'album', s.album, 'genre', s.genre, 'artworkUrl', s.artwork_url, 'previewUrl', s.preview_url,
             'appleMusicUrl', s.apple_music_url) order by s.position)
      from profile_songs s where s.user_id = ${userIdSql}
  ), '[]'::json)`;
}

/** Postgres sends bigints in JSON as numbers; Apple's ids are well inside the safe range. */
export function toSongDtos(rows: ReadonlyArray<SongDto>): SongDto[] {
  return rows.map((s) => ({ ...s, trackId: Number(s.trackId), artistId: s.artistId === null ? null : Number(s.artistId) }));
}

/** "Title by Artist", for reports and the moderation console. */
export function songLine(s: Pick<SongDto, 'title' | 'artist'>): string {
  return `${s.title} by ${s.artist}`;
}

/** Replaces someone's soundtrack with these songs, in this order. */
export async function replaceSongs(db: Queryable, userId: string, songs: ReadonlyArray<SongInput>): Promise<void> {
  await db.query(`delete from profile_songs where user_id = $1`, [userId]);
  if (!songs.length) return;
  await db.query(
    `insert into profile_songs (user_id, position, track_id, artist_id, title, artist, album, genre,
                                artwork_url, preview_url, apple_music_url)
     select $1, t.ord - 1, t.track_id, t.artist_id, t.title, t.artist, t.album, t.genre, t.artwork_url, t.preview_url, t.apple_music_url
       from unnest($2::bigint[], $3::bigint[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[])
            with ordinality as t(track_id, artist_id, title, artist, album, genre, artwork_url, preview_url, apple_music_url, ord)`,
    [
      userId,
      songs.map((s) => s.trackId),
      songs.map((s) => s.artistId),
      songs.map((s) => s.title),
      songs.map((s) => s.artist),
      songs.map((s) => s.album),
      songs.map((s) => s.genre),
      songs.map((s) => s.artworkUrl),
      songs.map((s) => s.previewUrl),
      songs.map((s) => s.appleMusicUrl),
    ],
  );
}
