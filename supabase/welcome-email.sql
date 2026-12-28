-- The welcome email (sent by supabase/functions/first-workout-email). Run once in the SQL editor, BEFORE deploying
-- the updated function. Safe to run again: the second time it changes nothing.

-- 1. When each account got its welcome email. Accounts there already are marked as done (with a date long past), so
--    only people who sign up from now on get one.
alter table public.profiles add column if not exists welcome_email_at timestamptz default '2000-01-01 00:00:00+00';
alter table public.profiles alter column welcome_email_at drop default;
-- (For the one-time thank-you email, sent only once thank-you-email.sql gives people a time.)
alter table public.profiles add column if not exists thank_you_due_at timestamptz;
alter table public.profiles add column if not exists thank_you_email_at timestamptz;

-- 2. The email job runs every 10 minutes (it was every hour), so the welcome comes soon after the first sign-in.
select cron.alter_job(jobid, schedule := '7-57/10 * * * *') from cron.job where jobname = 'altiro-first-workout-email';

-- 3. Check: still_to_welcome is 0 (or only someone who signed up in the last moments), and email_job says
--    7-57/10 * * * *. (Empty: the job isn't set up; run supabase/first-workout-email.sql.)
select count(*) as accounts, count(*) filter (where welcome_email_at is null) as still_to_welcome,
  (select schedule from cron.job where jobname = 'altiro-first-workout-email' and active) as email_job
from public.profiles;
