-- Premium (docs/10-roadmap.md M15). Prices live in Stripe and are read from it, never stored or
-- made up here. Whether someone has Premium is worked out from these rows when it's needed: an
-- active subscription, or time given by an admin.

-- The person's customer record at Stripe (created by Stripe Checkout on their first purchase).
create table billing_customers (
  user_id             uuid primary key references users(id) on delete cascade,
  stripe_customer_id  text not null unique,
  created_at          timestamptz not null default now()
);

-- Subscriptions as the payment provider last reported them.
create table subscriptions (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references users(id) on delete cascade,
  store                   text not null check (store in ('stripe', 'app_store', 'play_store')),
  store_subscription_ref  text not null,
  price_ref               text not null,
  -- The provider's own status, as given (Stripe: active, trialing, past_due, canceled, unpaid,
  -- incomplete, incomplete_expired, paused).
  status                  text not null,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean not null default false,
  cancel_at               timestamptz,
  ended_at                timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (store, store_subscription_ref)
);
create index subscriptions_user on subscriptions (user_id);

-- Premium given by an admin (for example to test it, or to make up for a problem).
create table premium_grants (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  granted_by  uuid references users(id) on delete set null,
  reason      text not null check (char_length(reason) between 3 and 500),
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  revoked_by  uuid references users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index premium_grants_user on premium_grants (user_id, expires_at);

-- Payment provider notifications already handled, so a repeat isn't processed twice. Only the id
-- and type are kept, not the contents.
create table webhook_events (
  provider     text not null,
  event_id     text not null,
  type         text not null,
  received_at  timestamptz not null default now(),
  primary key (provider, event_id)
);
