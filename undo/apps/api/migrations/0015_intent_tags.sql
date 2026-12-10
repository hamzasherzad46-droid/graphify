-- What someone is here for, as tags: any of "relationship", "casual" and "friends" (at least one).
-- Two people are shown to each other when they share at least one tag. This replaces the single
-- intent (dating, friendship or both), the relationship goal on a dating profile, and the
-- relationship-goal filter in discovery preferences.
alter table profiles
  add column intents text[] not null default '{}'
    check (intents <@ array['relationship', 'casual', 'friends']::text[]);

-- Existing profiles keep what they said: long-term dating is "relationship", short-term is
-- "casual", open or undecided dating is both, and friendship is "friends".
update profiles set intents = array(
  select t from unnest(array[
    case when intent in ('dating', 'both') and coalesce(relationship_goal, 'open') in ('long_term', 'open', 'figuring_out')
         then 'relationship' end,
    case when intent in ('dating', 'both') and coalesce(relationship_goal, 'open') in ('short_term', 'open', 'figuring_out')
         then 'casual' end,
    case when intent in ('friendship', 'both') then 'friends' end
  ]) t where t is not null
);

alter table profiles add constraint profiles_intents_not_empty check (cardinality(intents) >= 1);
alter table profiles alter column intents drop default;
create index profiles_intents on profiles using gin (intents);

alter table profiles drop column intent, drop column relationship_goal;
alter table discovery_preferences drop column relationship_goals;
drop type intent;
