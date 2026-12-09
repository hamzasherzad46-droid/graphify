-- UNDUX: a second paid tier above UNDO+ ("plus"). Which tier a subscription buys comes from the
-- `undo_tier` label on its Stripe product; time given by the team names its tier directly.
-- Everything stored before this is UNDO+.
alter table subscriptions
  add column tier text not null default 'plus' check (tier in ('plus', 'undux'));

alter table premium_grants
  add column tier text not null default 'plus' check (tier in ('plus', 'undux'));
