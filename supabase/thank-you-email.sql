-- The one-time thank-you email to the accounts from before the welcome email (sent by
-- supabase/functions/first-workout-email). Run welcome-email.sql and deploy the updated function first.
-- Nothing is sent until part 2 or part 3 is run. Run each part on its own.

-- ===== Part 1: the columns =====
alter table public.profiles add column if not exists thank_you_due_at timestamptz;
alter table public.profiles add column if not exists thank_you_email_at timestamptz;

-- ===== Part 2: send it to yourself (within 10 minutes; a second time only after a day) =====
update public.profiles set thank_you_due_at = now(), thank_you_email_at = null
where id = (select id from auth.users where lower(email) = lower('YOUR_ACCOUNT_EMAIL'))
returning 'It is on its way' as thank_you_email;

-- ===== Part 3: everyone else, 40 a day from tomorrow at 9 am Pacific =====
-- Verified accounts from before the welcome email, not unsubscribed, not testers. The newest ones wait until 16 days
-- after they joined, when their first-workout reminders are over. Safe to run again: nobody gets it twice.
with who as (
  select p.id, p.created_at, row_number() over (order by p.created_at) - 1 as n
  from public.profiles p join auth.users u on u.id = p.id
  where p.welcome_email_at < '2001-01-01' and p.thank_you_due_at is null and p.thank_you_email_at is null
    and u.email_confirmed_at is not null and not coalesce(p.email_opt_out, false) and not coalesce(p.tester, false)
), queued as (
  update public.profiles p
  set thank_you_due_at = greatest(((current_date + 1 + (who.n / 40)::int) + time '09:00') at time zone 'America/Los_Angeles', who.created_at + interval '16 days')
  from who where who.id = p.id
  returning p.thank_you_due_at
)
select thank_you_due_at::date as day, count(*) as emails from queued group by 1 order by 1;

-- ===== To stop it (whoever hasn't got it yet) =====
-- update public.profiles set thank_you_due_at = null where thank_you_email_at is null;
