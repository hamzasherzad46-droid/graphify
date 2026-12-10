-- Profile prompts: up to three per profile, each a question from the fixed list in the app
-- (PROFILE_PROMPTS in packages/shared) with the member's answer. Same text rules as the bio:
-- no links, checked by the API; the database holds the limits.
create table profile_prompts (
  user_id    uuid not null references profiles(user_id) on delete cascade,
  position   smallint not null check (position between 0 and 2),
  prompt_id  text not null check (prompt_id ~ '^[a-z_]{1,40}$'),
  answer     text not null check (char_length(answer) between 1 and 200),
  updated_at timestamptz not null default now(),
  primary key (user_id, position),
  unique (user_id, prompt_id)
);
