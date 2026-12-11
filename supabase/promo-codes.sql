-- Promo codes for friends who promote Altiro (see docs/promo-codes.md).
-- Run once in Supabase -> SQL Editor. Safe to run again.
--
-- A friend gets a code (MARCUS). A new account that uses it gets free_days more of the free trial, and the
-- code stays on that account for good, so the friend is paid for each follower who subscribes: a flat
-- payout_usd per follower, or (switched over later) a share of what their followers pay.
-- Users can't read or change these tables: the app only calls promo_code_check and redeem_promo_code, and
-- reads its own redemption. The report lives in the `private` schema, which the app can't reach.

create table if not exists public.promo_codes (
  code text primary key check (code ~ '^[A-Z0-9_-]{2,24}$'), -- capitals, digits, - and _ (2 to 24)
  owner_name text not null,                                   -- the friend
  owner_contact text,                                         -- how you pay them (Venmo, PayPal, email...)
  payout_usd numeric not null default 10,                     -- paid per follower who subscribes
  free_days int not null default 7 check (free_days between 1 and 365), -- extra free days for followers
  active boolean not null default true,                       -- false = the code stops working for new sign-ups
  created_at timestamptz not null default now()
);
alter table public.promo_codes alter column free_days set default 7; -- an extra free week (14 days in all)
alter table public.promo_codes enable row level security; -- (no policies: only the functions below and the SQL Editor)
-- Revenue share instead of the flat amount: followers who first pay on or after share_from count toward a
-- share_pct share of what reaches you from them (after the store's cut and tax), for their first share_months
-- months (null: no limit). Followers who first paid before share_from stay on the flat amount.
alter table public.promo_codes add column if not exists payout_type text not null default 'flat' check (payout_type in ('flat', 'share'));
alter table public.promo_codes add column if not exists share_pct numeric check (share_pct between 0 and 100);
alter table public.promo_codes add column if not exists share_from date;
alter table public.promo_codes add column if not exists share_months int check (share_months > 0);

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

-- Every payment and refund (kept by the revenuecat-webhook function), for revenue shares.
create table if not exists public.subscription_payments (
  id bigint generated always as identity primary key,
  event_id text not null unique,  -- RevenueCat's event (a delivery sent twice is kept once)
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('payment', 'refund')),
  paid_at timestamptz not null,
  product_id text,
  store text,
  price_usd numeric,     -- what the customer paid, in US dollars (negative for a refund)
  proceeds_usd numeric,  -- what reaches you after the store's cut and tax, when RevenueCat says
  currency text,
  price_local numeric
);
create index if not exists subscription_payments_user on public.subscription_payments (user_id, paid_at);
alter table public.subscription_payments enable row level security; -- (no policies)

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

drop view if exists private.promo_report;
drop view if exists private.promo_followers;

-- Each follower: which deal they count under, and what they've paid. (A share counts what reaches you, after
-- the store's cut and tax; where RevenueCat didn't say, 85% of the price -- the small-business store fee.)
create view private.promo_followers as
with f as (
  select r.code, r.user_id, r.redeemed_at, s.first_paid_at, s.refunded_at, s.status, s.expires_at,
    c.payout_type = 'share' and s.first_paid_at is not null
      and s.first_paid_at::date >= coalesce(c.share_from, '-infinity'::date) as on_share,
    c.share_months
  from public.promo_redemptions r
  join public.promo_codes c on c.code = r.code
  left join public.subscriptions s on s.user_id = r.user_id
)
select f.code, u.email, f.redeemed_at::date as joined, f.first_paid_at::date as first_paid, f.status,
  f.refunded_at::date as refunded,
  case when f.first_paid_at is null then null when f.on_share then 'share' else 'flat' end as deal,
  -- flat: paid at least 30 days ago and not refunded
  (not f.on_share and f.first_paid_at <= now() - interval '30 days' and f.refunded_at is null) as flat_payable,
  -- share: what reached you from them that counts (payments at least 30 days old; refunds right away)
  case when f.on_share then coalesce((
    select round(sum(coalesce(p.proceeds_usd, p.price_usd * 0.85)), 2) from public.subscription_payments p
    where p.user_id = f.user_id
      and (p.kind = 'refund' or p.paid_at <= now() - interval '30 days')
      and (f.share_months is null or p.paid_at < f.first_paid_at + make_interval(months => f.share_months))
  ), 0) end as share_revenue_usd,
  coalesce((select round(sum(p.price_usd), 2) from public.subscription_payments p where p.user_id = f.user_id), 0) as paid_in_all_usd,
  f.user_id
from f join auth.users u on u.id = f.user_id
order by f.code, f.redeemed_at desc;

-- One line per code: sign-ups, who paid, who is subscribed now, and what you owe.
-- Flat: payout_usd for each follower who paid at least 30 days ago and wasn't refunded (so a quick refund
-- never gets paid out). Share: share_pct of what reached you from followers on the share.
create view private.promo_report as
with per as (
  select c.code, c.owner_name, c.owner_contact, c.payout_type, c.payout_usd, c.share_pct, c.share_from, c.share_months,
    c.free_days, c.active,
    count(f.user_id) as signups,
    count(*) filter (where s.first_paid_at is not null and s.refunded_at is null) as subscribed,
    count(*) filter (where s.first_paid_at is not null and s.refunded_at is null
                     and (s.status in ('active', 'billing_issue') or s.expires_at > now())) as subscribed_now,
    count(*) filter (where f.flat_payable) as flat_payable,
    coalesce(sum(f.share_revenue_usd), 0) as share_revenue_usd
  from public.promo_codes c
  left join private.promo_followers f on f.code = c.code
  left join public.subscriptions s on s.user_id = f.user_id
  group by c.code
), paid as (
  select code, sum(amount_usd) as paid_usd from public.promo_payouts group by code
), earned as (
  select per.*, round(per.flat_payable * per.payout_usd + per.share_revenue_usd * coalesce(per.share_pct, 0) / 100, 2) as earned_usd
  from per
)
select earned.code, earned.owner_name, earned.owner_contact, earned.payout_type, earned.payout_usd, earned.share_pct,
  earned.share_from, earned.share_months, earned.free_days, earned.active, earned.signups, earned.subscribed,
  earned.subscribed_now, earned.flat_payable, earned.share_revenue_usd, earned.earned_usd,
  coalesce(paid.paid_usd, 0) as paid_usd,
  earned.earned_usd - coalesce(paid.paid_usd, 0) as owed_usd
from earned left join paid on paid.code = earned.code
order by owed_usd desc, signups desc;
