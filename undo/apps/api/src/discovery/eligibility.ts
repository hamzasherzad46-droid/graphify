export interface EligibilityOptions {
  excludeMySwipes: boolean;
  /** Apply consented ethnicity and skin-tone filters (only when the feature is switched on). */
  sensitiveFilters: boolean;
  extraWhere?: string;
}

/**
 * Consented ethnicity and skin-tone filters, both ways. Only a value someone chose to share can
 * exclude them: people who have shared nothing are never filtered out, so sharing is never
 * needed to be seen. Compared as keyed blind indexes; raw values are never stored.
 */
function sensitiveMismatch(preferrer: string, sharer: string): string {
  return `
       and not exists (
         select 1 from sensitive_preferences sp join sensitive_attributes sa on sa.user_id = ${sharer}.id
          where sp.user_id = ${preferrer}.id
            and (
              (cardinality(sp.ethnicity) > 0 and cardinality(sa.ethnicity) > 0 and not (sp.ethnicity && sa.ethnicity))
              or (cardinality(sp.skin_tone) > 0 and sa.skin_tone is not null and not (sa.skin_tone = any(sp.skin_tone)))
            )
       )`;
}
const SENSITIVE_FILTERS_SQL = `${sensitiveMismatch('me', 'c')}${sensitiveMismatch('c', 'me')}`;

/**
 * SQL for "who may this viewer see?". Used by discovery and re-checked when someone likes a
 * profile, so a client cannot like or match anyone outside the mutual filters or across a block.
 *
 * Parameters: $1 = viewer id. Produces columns from `c` (candidate user), `cp` (profile),
 * and `dist.km` (snapped distance, or null when either side has no location).
 */
export function eligibleCandidatesSql(options: EligibilityOptions): string {
  return `
    with me as (
      select u.id, u.date_of_birth, p.gender, p.intent, p.lat_snapped as lat, p.lng_snapped as lng,
             p.country_code, lower(p.city) as city, p.languages, p.relationship_goal,
             d.seek_genders, d.age_min, d.age_max, d.max_distance_km, d.shared_language_only, d.relationship_goals
        from users u
        join profiles p on p.user_id = u.id
        join discovery_preferences d on d.user_id = u.id
       where u.id = $1
    )
    select c.id, c.last_active_at, cp.intent, cp.relationship_goal, cp.languages, cp.interests, dist.km,
           cd.max_distance_km as their_max_distance_km
      from me
      join users c on c.id <> me.id
      join profiles cp on cp.user_id = c.id
      join discovery_preferences cd on cd.user_id = c.id
      cross join lateral (
        select case when me.lat is not null and cp.lat_snapped is not null then
          2 * 6371.0088 * asin(least(1, sqrt(
            power(sin(radians(cp.lat_snapped - me.lat) / 2), 2) +
            cos(radians(me.lat)) * cos(radians(cp.lat_snapped)) *
            power(sin(radians(cp.lng_snapped - me.lng) / 2), 2))))
        end as km
      ) dist
     where c.status = 'active'
       and c.email_verified_at is not null
       and c.age_verified_at is not null
       and cp.visible
       -- Verified before visible: at least one photo approved by moderation.
       and exists (select 1 from photos ph where ph.user_id = c.id and ph.moderation_status = 'approved')
       -- Gender preferences, both ways.
       and cp.gender = any(me.seek_genders)
       and me.gender = any(cd.seek_genders)
       -- Age preferences, both ways (age >= n  <=>  born on or before today minus n years).
       and c.date_of_birth <= current_date - make_interval(years => me.age_min::int)
       and c.date_of_birth > current_date - make_interval(years => me.age_max::int + 1)
       and me.date_of_birth <= current_date - make_interval(years => cd.age_min::int)
       and me.date_of_birth > current_date - make_interval(years => cd.age_max::int + 1)
       -- Compatible intent: dating with dating, friendship with friendship, "both" with either.
       and (me.intent = 'both' or cp.intent = 'both' or me.intent = cp.intent)
       -- "Only people who share a language", if either person asked for it.
       and ((not me.shared_language_only and not cd.shared_language_only) or cp.languages && me.languages)
       -- Relationship goals, both ways. Someone who hasn't chosen a goal is not filtered out.
       and (cardinality(me.relationship_goals) = 0 or cp.relationship_goal is null
            or cp.relationship_goal = any(me.relationship_goals))
       and (cardinality(cd.relationship_goals) = 0 or me.relationship_goal is null
            or me.relationship_goal = any(cd.relationship_goals))
       -- Within both people's distance limits; same town when either has not shared a location.
       and (
         (dist.km is not null and dist.km <= least(me.max_distance_km, cd.max_distance_km))
         or (dist.km is null and cp.country_code = me.country_code and lower(cp.city) = me.city)
       )
       -- Blocks in either direction.
       and not exists (
         select 1 from blocks b
          where (b.blocker_id = me.id and b.blocked_id = c.id) or (b.blocker_id = c.id and b.blocked_id = me.id)
       )
       ${
         options.excludeMySwipes
           ? `-- People I already liked or unmatched; people I passed on in the last 30 days.
       and not exists (
         select 1 from swipes s
          where s.actor_id = me.id and s.target_id = c.id
            and (s.action <> 'pass' or s.created_at > now() - interval '30 days')
       )`
           : ''
       }
       -- People who passed on me in the last 30 days or unmatched me.
       and not exists (
         select 1 from swipes s
          where s.actor_id = c.id and s.target_id = me.id
            and (s.action = 'unmatched' or (s.action = 'pass' and s.created_at > now() - interval '30 days'))
       )
       -- Existing matches.
       and not exists (
         select 1 from matches m where m.user_low = least(me.id, c.id) and m.user_high = greatest(me.id, c.id)
       )
       ${options.sensitiveFilters ? SENSITIVE_FILTERS_SQL : ''}
       ${options.extraWhere ?? ''}`;
}
