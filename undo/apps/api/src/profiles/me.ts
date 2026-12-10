import {
  ageOn,
  type AgeStatus,
  sortIntents,
  type Gender,
  type MeDto,
  type OnboardingStep,
  type PhotoDto,
  type SongDto,
  type VoiceSetting,
} from '@undo/shared';
import type { Config } from '../config';
import type { Queryable } from '../db';
import { notFound } from '../errors';
import { signMediaUrl } from '../media/signing';
import { promptsJson, toPromptDtos } from './prompts';
import { songsJson, toSongDtos } from './soundtrack';

export async function loadMe(db: Queryable, config: Config, userId: string): Promise<MeDto> {
  const { rows } = await db.query(
    `select u.id, u.email, u.email_verified_at, u.date_of_birth, u.status, u.age_verified_at, u.created_at,
            exists (select 1 from staff_members s where s.user_id = u.id) as is_staff,
            (select status from age_checks a where a.user_id = u.id order by created_at desc limit 1) as last_age_check,
            to_jsonb(p) as profile, to_jsonb(d) as prefs, to_jsonb(ps) as privacy,
            ${promptsJson('u.id')} as prompts,
            ${songsJson('u.id')} as songs
       from users u
       left join profiles p on p.user_id = u.id
       left join discovery_preferences d on d.user_id = u.id
       left join privacy_settings ps on ps.user_id = u.id
      where u.id = $1`,
    [userId],
  );
  const r = rows[0];
  if (!r) throw notFound('Account not found.');

  const photoRows = await db.query<{
    id: string;
    position: number;
    moderation_status: PhotoDto['status'];
    rejection_reason: string | null;
    storage_key: string;
    thumb_key: string;
  }>(
    `select id, position, moderation_status, rejection_reason, storage_key, thumb_key
       from photos where user_id = $1 order by position`,
    [userId],
  );
  const photos: PhotoDto[] = photoRows.rows.map((p) => ({
    id: p.id,
    position: p.position,
    status: p.moderation_status,
    rejectionReason: p.rejection_reason,
    url: signMediaUrl(config.publicApiUrl, config.appSecret, p.storage_key),
    thumbUrl: signMediaUrl(config.publicApiUrl, config.appSecret, p.thumb_key),
  }));

  let ageStatus: AgeStatus = 'unverified';
  if (r.age_verified_at) ageStatus = 'verified';
  else if (r.last_age_check === 'pending') ageStatus = 'pending';
  else if (r.last_age_check === 'failed') ageStatus = 'failed';

  const p = r.profile as Record<string, unknown> | null;
  const d = r.prefs as Record<string, unknown> | null;
  const ps = r.privacy as Record<string, unknown> | null;

  const profile: MeDto['profile'] = p
    ? {
        displayName: p.display_name as string,
        bio: p.bio as string,
        gender: p.gender as Gender,
        intents: sortIntents(p.intents as string[]),
        prompts: toPromptDtos(r.prompts as Array<{ promptId: string; answer: string }>),
        soundtrack: toSongDtos(r.songs as SongDto[]),
        languages: p.languages as string[],
        interests: p.interests as string[],
        countryCode: p.country_code as string,
        city: p.city as string,
        hasLocation: p.lat_snapped !== null,
        visible: p.visible as boolean,
      }
    : null;

  const preferences: MeDto['preferences'] = d
    ? {
        seekGenders: d.seek_genders as Gender[],
        ageMin: d.age_min as number,
        ageMax: d.age_max as number,
        maxDistanceKm: d.max_distance_km as number,
        sharedLanguageOnly: (d.shared_language_only as boolean | undefined) ?? false,
      }
    : null;

  const privacy: MeDto['privacy'] = {
    showDistance: (ps?.show_distance as boolean | undefined) ?? true,
    readReceipts: (ps?.read_receipts as boolean | undefined) ?? true,
    typingIndicators: (ps?.typing_indicators as boolean | undefined) ?? true,
    showActiveStatus: (ps?.show_active_status as boolean | undefined) ?? true,
    showAsMutual: ((ps?.mutuals_visibility as string | undefined) ?? 'connections') === 'connections',
    allowIntros: (ps?.allow_intros as boolean | undefined) ?? true,
    voiceMessages: (ps?.voice_messages as VoiceSetting | undefined) ?? 'on',
  };

  const emailVerified = r.email_verified_at !== null;
  let nextStep: OnboardingStep = 'done';
  if (!emailVerified) nextStep = 'verify_email';
  else if (ageStatus !== 'verified') nextStep = 'age_check';
  else if (!profile) nextStep = 'profile';
  else if (!photos.some((ph) => ph.status !== 'rejected')) nextStep = 'photos';
  else if (!preferences) nextStep = 'preferences';

  return {
    user: {
      id: r.id,
      email: r.email,
      emailVerified,
      age: ageOn(r.date_of_birth),
      ageStatus,
      status: r.status,
      isStaff: r.is_staff,
      createdAt: (r.created_at as Date).toISOString(),
    },
    profile,
    photos,
    preferences,
    privacy,
    nextStep,
  };
}
