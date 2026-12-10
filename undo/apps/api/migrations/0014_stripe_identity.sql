-- Stripe Identity age checks: why an attempt didn't pass (Stripe's error code, or "under_18"),
-- so the app can say what to do next and staff can see it. Never images or document details.
alter table age_checks add column failure_reason text;
