-- Promo codes for friends who promote Altiro (see docs/promo-codes.md).
-- Run once in Supabase -> SQL Editor. Safe to run again.
--
-- A friend gets a code (MARCUS). A new account that uses it gets free_days more of the free trial, and the
-- code stays on that account for good, so the friend is paid payout_usd for each follower who subscribes.
-- Users can't read or change these tables: the app only calls promo_code_check and redeem_promo_code, and
-- reads its own redemption. The report lives in the `private` schema, which the app can't reach.

create table if not exists public.promo_codes (
  code text primary key check (code ~ '^[A-Z0-9_-]{2,24}$'), -- capitals, digits, - and _ (2 to 24)
  owner_name text not null,                                   -- the friend
  owner_contact text,                                         -- how you pay them (Venmo, PayPal, email...)
  payout_usd numeric not null default 10,                     -- paid per follower who subscribes
  free_days int not null default 30 check (free_days between 1 and 365), -- extra free days for followers
  active boolean not null default true,                       -- false = the code stops working for new sign-ups
  created_at timestamptz not null default now()
);
alter table public.promo_codes enable row level security; -- (no policies: only the functions below and the SQL Editor)

create table if not exists public.promo_redemptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null references public.promo_codes(code),
  free_days int not null,
  redeemed_at timestamptz not null default now()
);
alter table public.promo_redemptions enable row level security;
drop policy if exists "read own promo code" on public.promo_redemptions;
create policy "read own promo code" on public.promo_redemptions for select using (auth.uid() = user_id);

create table if not exists public.promo_payouts (
  id bigint generated always as identity primary key,
  code text not null references public.promo_codes(code),
  amount_usd numeric not null,
  subscribers int,
  paid_on date not null default current_date,
  note text
);
alter table public.promo_payouts enable row level security; -- (no policies)

-- When an account first paid, and a refund (kept by the revenuecat-webhook function).
alter table public.subscriptions add column if not exists first_paid_at timestamptz;
alter table public.subscriptions add column if not exists refunded_at timestamptz;

-- Is this code real? (Before an account exists: the sign-up screen.) Says only how many free days it gives.
create or replace function public.promo_code_check(p_code text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('free_days', free_days) from promo_codes where code = upper(btrim(p_code)) and active;
$$;

-- Puts a code on the signed-in account: once, and only in its first 7 days (its free week).
create or replace function public.redeem_promo_code(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c promo_codes%rowtype;
  r promo_redemptions%rowtype;
  made timestamptz;
begin
  if uid is null then return json_build_object('ok', false, 'reason', 'signed_out'); end if;
  select * into r from promo_redemptions where user_id = uid;
  if found then return json_build_object('ok', false, 'reason', 'already', 'code', r.code, 'free_days', r.free_days); end if;
  select * into c from promo_codes where code = upper(btrim(p_code)) and active;
  if not found then return json_build_object('ok', false, 'reason', 'invalid'); end if;
  select created_at into made from auth.users where id = uid;
  if made is null or made < now() - interval '7 days' then return json_build_object('ok', false, 'reason', 'too_late'); end if;
  insert into promo_redemptions (user_id, code, free_days) values (uid, c.code, c.free_days) on conflict (user_id) do nothing;
  select * into r from promo_redemptions where user_id = uid;
  return json_build_object('ok', r.code = c.code, 'reason', case when r.code = c.code then null else 'already' end, 'code', r.code, 'free_days', r.free_days);
end;
$$;

revoke all on function public.promo_code_check(text) from public;
revoke all on function public.redeem_promo_code(text) from public;
grant execute on function public.promo_code_check(text) to anon, authenticated;
grant execute on function public.redeem_promo_code(text) to authenticated;

-- ---- The report (yours only) ----
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- One line per code: sign-ups, who paid, who is subscribed now, and what you owe.
-- "Payable" = paid at least 30 days ago and not refunded (so a quick refund never gets paid out).
create or replace view private.promo_report as
with follower as (
  select r.code, r.user_id, s.first_paid_at, s.refunded_at, s.status, s.expires_at
  from public.promo_redemptions r left join public.subscriptions s on s.user_id = r.user_id
), paid as (
  select code, sum(amount_usd) as paid_usd from public.promo_payouts group by code
), counts as (
  select c.code, c.owner_name, c.owner_contact, c.payout_usd, c.free_days, c.active,
    count(f.user_id) as signups,
    count(*) filter (where f.first_paid_at is not null and f.refunded_at is null) as subscribed,
    count(*) filter (where f.first_paid_at is not null and f.refunded_at is null
                     and (f.status in ('active', 'billing_issue') or f.expires_at > now())) as subscribed_now,
    count(*) filter (where f.first_paid_at <= now() - interval '30 days' and f.refunded_at is null) as payable
  from public.promo_codes c left join follower f on f.code = c.code
  group by c.code
)
select counts.*, counts.payable * counts.payout_usd as earned_usd,
  coalesce(paid.paid_usd, 0) as paid_usd,
  counts.payable * counts.payout_usd - coalesce(paid.paid_usd, 0) as owed_usd
from counts left join paid on paid.code = counts.code
order by owed_usd desc, signups desc;

-- Each follower, for a closer look (who, when they joined, when they paid).
create or replace view private.promo_followers as
select r.code, u.email, r.redeemed_at::date as joined, s.first_paid_at::date as first_paid,
  s.status, s.refunded_at::date as refunded,
  (s.first_paid_at <= now() - interval '30 days' and s.refunded_at is null) as payable
from public.promo_redemptions r
join auth.users u on u.id = r.user_id
left join public.subscriptions s on s.user_id = r.user_id
order by r.code, r.redeemed_at desc;
