-- Photo bytes for MEDIA_STORAGE=database: hosting without a lasting disk (such as a free test
-- copy). Production uses object storage instead and refuses to start with this setting.
create table media_objects (
  key text primary key,
  data bytea not null,
  created_at timestamptz not null default now()
);
