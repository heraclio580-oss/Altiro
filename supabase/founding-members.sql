-- Founding members: the first 100 accounts get Altiro Pro free for life (see docs/founding-members.md).
-- Run once in Supabase -> SQL Editor. Safe to run again. Nothing changes for anyone until launch day, when
-- you run `select private.founding_launch();` (the steps are in docs/founding-members.md).
--
-- On launch day the accounts that already exist are numbered #1, #2, ... in sign-up order (leaving out the
-- emails in founding_excluded: the store review account and your test accounts). Then the offer opens: the
-- next numbers, up to #100, go to new accounts in the order they finish all three steps -- verify their
-- email, build a plan, log their first workout. The database gives the number at that moment (when the
-- workout is saved, from any version of the app, or when the app asks), it never
-- changes, and two people can never get the same one. A number comes with Pro for life (a 'lifetime' row in
-- subscriptions, which store events never replace).

-- The switch and the size of the offer (one row).
create table if not exists public.founding_config (
  id int primary key default 1 check (id = 1),
  open boolean not null default false,  -- true from launch day: new accounts can claim the spots left
  spots int not null default 100
);
insert into public.founding_config (id) values (1) on conflict (id) do nothing;
alter table public.founding_config enable row level security; -- (no policies: read through founding_status)

create table if not exists public.founding_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  number int not null unique check (number > 0),
  how text not null check (how in ('launch', 'claimed')), -- numbered on launch day, or claimed after
  claimed_at timestamptz not null default now()
);
alter table public.founding_members enable row level security;
drop policy if exists "read own founding number" on public.founding_members;
create policy "read own founding number" on public.founding_members for select using (auth.uid() = user_id);

-- Accounts that never get a number (the store review account, your own test accounts).
create table if not exists public.founding_excluded (
  email text primary key
);
alter table public.founding_excluded enable row level security; -- (no policies)

-- For the app and the website: is the offer open, how many spots are left, and (signed in) your number.
create or replace function public.founding_status()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'open', c.open,
    'spots', c.spots,
    'taken', t.n,
    'left', greatest(c.spots - t.n, 0),
    'number', (select number from founding_members where user_id = auth.uid())
  )
  from founding_config c, (select count(*)::int as n from founding_members) t
  where c.id = 1;
$$;

-- Have they done all three steps? (Checked here, from what's saved, not taken from the app's word.)
create or replace function public.founding_steps(uid uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'verified', exists (select 1 from auth.users u where u.id = uid and u.email_confirmed_at is not null),
    'plan', exists (select 1 from profiles p where p.id = uid and (p.goal is not null or p.own_since is not null)),
    'workout', exists (select 1 from workout_logs w where w.user_id = uid
                         and (w.completed_override is true or w.actual_run_distance > 0 or w.performance is not null
                              or exists (select 1 from manual_entries m where m.workout_log_id = w.id)))
            or exists (select 1 from planned_workouts pw where pw.user_id = uid and pw.completed
                         and pw.title <> 'Mobility & Stretch') -- (Home's 10-minute stretch isn't a workout)
            or exists (select 1 from recorded_sessions r where r.user_id = uid)
            or exists (select 1 from profiles p where p.id = uid and p.total_workouts > 0)
  );
$$;
revoke all on function public.founding_steps(uuid) from public, anon, authenticated;

-- Gives the account the next number, if all three steps are done and a spot is left. Called by the app
-- (claim_founding_spot) and by the database itself whenever a workout is saved (founding_auto_claim, below),
-- so it works in every version of the app, even ones from before this existed.
create or replace function public.founding_try_claim(uid uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  cfg founding_config%rowtype;
  mine int;
  steps json;
  mail text;
  n int;
begin
  if uid is null then return json_build_object('ok', false, 'reason', 'signed_out'); end if;
  select number into mine from founding_members where user_id = uid;
  if mine is not null then return json_build_object('ok', true, 'number', mine, 'already', true); end if;
  select * into cfg from founding_config where id = 1;
  if not found or not cfg.open then return json_build_object('ok', false, 'reason', 'closed'); end if;
  select lower(email) into mail from auth.users where id = uid;
  if exists (select 1 from founding_excluded e where lower(e.email) = mail) then
    return json_build_object('ok', false, 'reason', 'excluded');
  end if;
  steps := founding_steps(uid);
  if not ((steps->>'verified')::boolean and (steps->>'plan')::boolean and (steps->>'workout')::boolean) then
    return json_build_object('ok', false, 'reason', 'not_ready', 'steps', steps);
  end if;
  -- One claim at a time, so two people can never get the same number.
  perform pg_advisory_xact_lock(hashtext('altiro_founding_members'));
  select number into mine from founding_members where user_id = uid;
  if mine is not null then return json_build_object('ok', true, 'number', mine, 'already', true); end if;
  select coalesce(max(number), 0) + 1 into n from founding_members;
  if n > cfg.spots then return json_build_object('ok', false, 'reason', 'full'); end if;
  insert into founding_members (user_id, number, how) values (uid, n, 'claimed');
  insert into subscriptions (user_id, entitlement, status, updated_at) values (uid, 'pro', 'lifetime', now())
  on conflict (user_id) do update set entitlement = 'pro', status = 'lifetime', updated_at = now();
  return json_build_object('ok', true, 'number', n);
end;
$$;
revoke all on function public.founding_try_claim(uuid) from public, anon, authenticated;

-- The app's call, for the signed-in account.
create or replace function public.claim_founding_spot()
returns json language sql security definer set search_path = public as $$
  select founding_try_claim(auth.uid());
$$;

-- Whenever a workout is saved (or a plan built): try to claim, quietly. Never in the way of saving.
create or replace function public.founding_auto_claim()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  uid uuid;
begin
  begin
    if tg_table_name = 'manual_entries' then select user_id into uid from workout_logs where id = new.workout_log_id;
    elsif tg_table_name = 'profiles' then uid := new.id;
    else uid := new.user_id;
    end if;
    if uid is not null and exists (select 1 from founding_config where id = 1 and open)
       and not exists (select 1 from founding_members where user_id = uid) then
      perform founding_try_claim(uid);
    end if;
  exception when others then
    null;
  end;
  return new;
end;
$$;
drop trigger if exists founding_auto_claim on public.workout_logs;
create trigger founding_auto_claim after insert or update on public.workout_logs for each row execute function public.founding_auto_claim();
drop trigger if exists founding_auto_claim on public.manual_entries;
create trigger founding_auto_claim after insert on public.manual_entries for each row execute function public.founding_auto_claim();
drop trigger if exists founding_auto_claim on public.planned_workouts;
create trigger founding_auto_claim after insert or update on public.planned_workouts for each row execute function public.founding_auto_claim();
drop trigger if exists founding_auto_claim on public.recorded_sessions;
create trigger founding_auto_claim after insert on public.recorded_sessions for each row execute function public.founding_auto_claim();
drop trigger if exists founding_auto_claim on public.profiles;
create trigger founding_auto_claim after update on public.profiles for each row execute function public.founding_auto_claim();

revoke all on function public.founding_status() from public;
revoke all on function public.claim_founding_spot() from public;
grant execute on function public.founding_status() to anon, authenticated;
grant execute on function public.claim_founding_spot() to authenticated;

-- ---- Yours only (SQL Editor) ----
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Before launch: who would be numbered, in order, and who is left out (and why).
create or replace view private.founding_preview as
with a as (
  select u.email, u.created_at,
    case
      when exists (select 1 from public.founding_excluded e where lower(e.email) = lower(u.email)) then 'left out: excluded'
      when u.email_confirmed_at is null then 'left out: email not verified'
      else 'gets a number'
    end as launch_day
  from auth.users u
), n as (
  select a.*, case when launch_day = 'gets a number'
    then row_number() over (partition by launch_day = 'gets a number' order by created_at) end as rn
  from a
)
select email, created_at::date as signed_up,
  case when rn > (select spots from public.founding_config where id = 1) then 'left out: over the limit' else launch_day end as launch_day,
  case when rn <= (select spots from public.founding_config where id = 1) then rn end as would_be
from n
order by would_be nulls last, created_at;

-- Everyone with a number.
create or replace view private.founding_list as
select f.number, u.email, f.how, f.claimed_at::date as since
from public.founding_members f join auth.users u on u.id = f.user_id
order by f.number;

-- Launch day, in one step: turns off early access (no more Pro for life for every new account), makes sure
-- every account from before now keeps Pro for life, numbers them, and opens the offer. Only does the
-- numbering once: run again, it changes nothing.
create or replace function private.founding_launch()
returns json language plpgsql security definer set search_path = public as $$
declare
  numbered int := 0;
  cfg founding_config%rowtype;
begin
  drop trigger if exists altiro_early_lifetime on auth.users;
  insert into subscriptions (user_id, entitlement, status, updated_at)
  select id, 'pro', 'lifetime', now() from auth.users
  on conflict (user_id) do update set entitlement = 'pro', status = 'lifetime', updated_at = now();
  select * into cfg from founding_config where id = 1;
  if not exists (select 1 from founding_members) then
    insert into founding_members (user_id, number, how)
    select id, row_number() over (order by created_at), 'launch'
    from (
      select u.id, u.created_at from auth.users u
      where u.email_confirmed_at is not null
        and not exists (select 1 from founding_excluded e where lower(e.email) = lower(u.email))
      order by u.created_at
      limit cfg.spots
    ) first_accounts;
    get diagnostics numbered = row_count;
  end if;
  update founding_config set open = true where id = 1;
  return json_build_object('numbered', numbered,
    'spots_left', greatest(cfg.spots - (select count(*) from founding_members), 0));
end;
$$;
revoke all on function private.founding_launch() from public, anon, authenticated;
