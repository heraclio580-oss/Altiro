-- The first-workout email and its reminders (see supabase/functions/first-workout-email and docs/first-workout-email.md).
-- Run once in the SQL editor, after deploying the function. It needs nothing secret typed in: the hourly job
-- is made from the workout-reminders job, which already carries the secret.

-- 1. Columns on profiles: when the first email went out, how many reminders followed (every 3 days, up to 4)
--    and when the last one did, and whether someone unsubscribed.
alter table public.profiles add column if not exists first_workout_email_at timestamptz;
alter table public.profiles add column if not exists email_opt_out boolean not null default false;
alter table public.profiles add column if not exists reminder_emails_sent smallint not null default 0;
alter table public.profiles add column if not exists last_reminder_email_at timestamptz;

-- 2. Every hour (at :17), call the function -- the same request the reminders job makes, to this function.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('altiro-first-workout-email') where exists (select 1 from cron.job where jobname = 'altiro-first-workout-email');
select cron.schedule('altiro-first-workout-email', '17 * * * *',
  replace((select command from cron.job where jobname = 'altiro-workout-reminders'),
          '/functions/v1/workout-reminders', '/functions/v1/first-workout-email'));

-- 3. Check: one row, its command calling first-workout-email.
select jobname, schedule, position('first-workout-email' in command) > 0 as calls_the_email_function
from cron.job where jobname = 'altiro-first-workout-email';
