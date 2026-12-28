-- The welcome email (sent by supabase/functions/first-workout-email). Run once in the SQL editor, BEFORE deploying
-- the updated function. Safe to run again: the second time it changes nothing.

-- 1. When each account got its welcome email. Accounts there already are marked as done (with a date long past), so
--    only people who sign up from now on get one.
alter table public.profiles add column if not exists welcome_email_at timestamptz default '2000-01-01 00:00:00+00';
alter table public.profiles alter column welcome_email_at drop default;

-- 2. Check: still_to_welcome should be 0 (or only someone who signed up in the last moments).
select count(*) as accounts, count(*) filter (where welcome_email_at is null) as still_to_welcome from public.profiles;
