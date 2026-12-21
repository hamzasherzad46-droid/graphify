-- Valley Living — Supabase schema.
-- Mirrors src/features/marketplace/types.ts. Media files live in Cloudflare R2;
-- tables store paths that src/lib/media.ts resolves against NEXT_PUBLIC_MEDIA_BASE_URL.

create type category_id as enum ('academic', 'homes', 'apartments', 'commercial');
create type tenure as enum ('sale', 'rent');
create type price_basis as enum ('guide', 'offers-over', 'pcm', 'pppw', 'per-annum');

-- Corporate clients: each receives a branded site that reads only its own listings.
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  domain text unique,
  brand jsonb not null default '{}'::jsonb,          -- logo path, colours, typography
  agreement_starts_on date,
  created_at timestamptz not null default now()
);

create table public.properties (
  id text primary key,                                 -- e.g. vl-0201
  slug text not null unique,
  client_id uuid references public.clients (id) on delete set null,
  title text not null,
  category category_id not null,
  type text not null,
  tenure tenure not null,
  price integer not null check (price >= 0),
  price_basis price_basis not null,
  area text not null,
  town text not null,
  region text not null,
  postcode_district text not null,
  lat double precision not null,
  lng double precision not null,
  bedrooms smallint not null default 0,
  bathrooms smallint not null default 0,
  receptions smallint not null default 0,
  area_sq_ft integer not null,
  epc char(1),
  council_tax text,
  features jsonb not null default '{}'::jsonb,         -- garden, parking, garage, lift, …
  nearby jsonb not null default '{}'::jsonb,           -- station, schools, university
  summary text not null,
  description text[] not null default '{}',
  highlights text[] not null default '{}',
  floor_plans jsonb not null default '[]'::jsonb,      -- [{label, rooms:[{id,name,x,y,w,h,kind}]}]
  has_3d boolean not null default false,
  sponsored boolean not null default false,
  marketed_by text not null,
  available_from text,
  status text not null default 'draft' check (status in ('draft', 'live', 'under-offer', 'let', 'sold', 'archived')),
  demo boolean not null default false,
  updated_at timestamptz not null default now()
);
create index properties_category_idx on public.properties (category) where status = 'live';
create index properties_town_idx on public.properties (town) where status = 'live';
create index properties_client_idx on public.properties (client_id);

create table public.property_photos (
  id uuid primary key default gen_random_uuid(),
  property_id text not null references public.properties (id) on delete cascade,
  position smallint not null,
  path text not null,                                  -- R2 object key
  alt text not null,
  credit text,
  unique (property_id, position)
);

create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  kind text not null check (kind in ('corporate', 'general', 'viewing')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);

-- Row-level security: the public can read live listings and submit enquiries, nothing else.
alter table public.clients enable row level security;
alter table public.properties enable row level security;
alter table public.property_photos enable row level security;
alter table public.enquiries enable row level security;

create policy "Live listings are public" on public.properties for select using (status = 'live');
create policy "Photos of live listings are public" on public.property_photos for select
  using (exists (select 1 from public.properties p where p.id = property_id and p.status = 'live'));
create policy "Anyone can submit an enquiry" on public.enquiries for insert to anon, authenticated with check (true);
-- Staff access is through the service role or an authenticated staff role (not shown).
