import {
  ageOn,
  displayDistanceKm,
  musicMatch,
  sortIntents,
  type Gender,
  type IntentTag,
  type PersonCardDto,
  type SongDto,
} from '@undo/shared';
import type { Queryable } from './db';
import { signMediaUrl } from './media/signing';
import type { Config } from './config';
import { promptsJson, toPromptDtos } from './profiles/prompts';
import { songsJson, toSongDtos } from './profiles/soundtrack';

interface PersonRow {
  user_id: string;
  date_of_birth: string;
  last_active_at: Date;
  display_name: string;
  bio: string;
  gender: Gender;
  intents: IntentTag[];
  languages: string[];
  interests: string[];
  city: string;
  country_code: string;
  km: number | null;
  show_distance: boolean;
  show_active: boolean;
  photos: Array<{ id: string; key: string; thumb: string }>;
  prompts: Array<{ promptId: string; answer: string }>;
  voice_first: boolean;
  photos_hidden: boolean;
  songs: SongDto[];
  viewer_songs: SongDto[];
}

const ACTIVE_RECENTLY_MS = 24 * 60 * 60 * 1000;

/**
 * Builds public person cards as seen by `viewerId`. Only approved photos are included.
 * Distance and activity are shown only when both people allow it (reciprocal privacy).
 */
export async function loadPersonCards(
  db: Queryable,
  config: Config,
  viewerId: string,
  userIds: string[],
): Promise<Map<string, PersonCardDto>> {
  const result = new Map<string, PersonCardDto>();
  if (userIds.length === 0) return result;
  const { rows } = await db.query<PersonRow>(
    `with viewer as (
       select p.lat_snapped as lat, p.lng_snapped as lng,
              coalesce(ps.show_distance, true) as show_distance,
              coalesce(ps.show_active_status, true) as show_active,
              ${songsJson('u.id')} as songs
         from users u
         left join profiles p on p.user_id = u.id
         left join privacy_settings ps on ps.user_id = u.id
        where u.id = $1
     )
     select u.id as user_id, u.date_of_birth, u.last_active_at,
            p.display_name, p.bio, p.gender, p.intents, p.languages, p.interests,
            p.city, p.country_code,
            case when viewer.lat is not null and p.lat_snapped is not null then
              2 * 6371.0088 * asin(least(1, sqrt(
                power(sin(radians(p.lat_snapped - viewer.lat) / 2), 2) +
                cos(radians(viewer.lat)) * cos(radians(p.lat_snapped)) *
                power(sin(radians(p.lng_snapped - viewer.lng) / 2), 2))))
            end as km,
            (viewer.show_distance and coalesce(ps.show_distance, true)) as show_distance,
            (viewer.show_active and coalesce(ps.show_active_status, true)) as show_active,
            coalesce((
              select json_agg(json_build_object('id', ph.id, 'key', ph.storage_key, 'thumb', ph.thumb_key)
                              order by ph.position)
                from photos ph
               where ph.user_id = u.id and ph.moderation_status = 'approved'
            ), '[]'::json) as photos,
            ${promptsJson('u.id')} as prompts,
            coalesce(ps.voice_messages, 'on') = 'voice_first' as voice_first,
            -- A blind date: no photos either way until both have revealed (after the date).
            exists (select 1 from meetups bd
                     where bd.kind = 'blind_date' and u.id <> $1
                       and bd.user_low = least($1::uuid, u.id) and bd.user_high = greatest($1::uuid, u.id)
                       and (bd.low_reveal_at is null or bd.high_reveal_at is null)) as photos_hidden,
            ${songsJson('u.id')} as songs,
            viewer.songs as viewer_songs
       from viewer, users u
       join profiles p on p.user_id = u.id
       left join privacy_settings ps on ps.user_id = u.id
      where u.id = any($2::uuid[])`,
    [viewerId, userIds],
  );
  const now = Date.now();
  for (const r of rows) {
    const songs = toSongDtos(r.songs);
    result.set(r.user_id, {
      userId: r.user_id,
      displayName: r.display_name,
      age: ageOn(r.date_of_birth),
      gender: r.gender,
      intents: sortIntents(r.intents),
      bio: r.bio,
      prompts: toPromptDtos(r.prompts),
      interests: r.interests,
      languages: r.languages,
      city: r.city,
      countryCode: r.country_code,
      distanceKm: r.show_distance && r.km !== null ? displayDistanceKm(r.km) : null,
      activeRecently: r.show_active ? now - r.last_active_at.getTime() < ACTIVE_RECENTLY_MS : null,
      photos: r.photos_hidden
        ? []
        : r.photos.map((ph) => ({
            id: ph.id,
            url: signMediaUrl(config.publicApiUrl, config.appSecret, ph.key),
            thumbUrl: signMediaUrl(config.publicApiUrl, config.appSecret, ph.thumb),
          })),
      ...(r.photos_hidden ? { photosHidden: true } : {}),
      voiceFirst: r.voice_first,
      soundtrack: songs,
      musicMatch: r.user_id === viewerId ? null : musicMatch(toSongDtos(r.viewer_songs), songs),
    });
  }
  return result;
}
