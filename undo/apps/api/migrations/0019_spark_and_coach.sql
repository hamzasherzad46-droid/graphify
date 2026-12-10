-- Spark: an AI host asks two matches the same question; each answers privately, and both answers
-- show once both have replied. Everything here goes when the match does (unmatch, block, or either
-- account being deleted), and an answer goes with its author's account.
create table spark_rounds (
  id           uuid primary key default gen_random_uuid(),
  match_id     uuid not null references matches(id) on delete cascade,
  number       smallint not null check (number between 1 and 12),
  level        text not null check (level in ('light', 'medium', 'deep')),
  kind         text not null check (kind in ('choice', 'open')),
  question     text not null check (char_length(question) between 1 and 300),
  options      text[] check (options is null or cardinality(options) = 2),
  model        text not null,
  created_at   timestamptz not null default now(),
  -- Set when the second person answers: from then on both see both answers, and nothing changes.
  revealed_at  timestamptz,
  unique (match_id, number),
  check ((kind = 'choice') = (options is not null))
);

create table spark_answers (
  round_id    uuid not null references spark_rounds(id) on delete cascade,
  user_id     uuid not null references users(id) on delete cascade,
  choice      smallint check (choice in (0, 1)),
  body        text check (body is null or char_length(body) between 1 and 300),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (round_id, user_id),
  check (choice is not null or body is not null)
);
create index spark_answers_user on spark_answers (user_id);

-- The first-date idea Spark suggests when the chemistry bar fills (the latest one).
create table spark_date_ideas (
  match_id    uuid primary key references matches(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  idea        text not null check (char_length(idea) between 1 and 600),
  why         text not null check (char_length(why) between 1 and 400),
  model       text not null,
  created_at  timestamptz not null default now()
);

-- Profile Coach: the member's latest review (only they ever see it). photo_ids maps the review's
-- photo numbers (1, 2, ...) to the photos it looked at.
create table profile_coach_reviews (
  user_id     uuid primary key references users(id) on delete cascade,
  about       text not null check (char_length(about) between 1 and 1000),
  photo_ids   uuid[] not null,
  result      jsonb not null,
  model       text not null,
  created_at  timestamptz not null default now()
);
