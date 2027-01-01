-- Altiro database schema (Supabase / Postgres)
-- Mirrors the in-memory `state` object from the current prototype, plus the
-- new tables needed for real accounts and subscription gating.
--
-- Apply with: supabase db push   (or paste into the SQL editor in the Supabase dashboard)

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles: one row per authenticated user (auth.users is managed by Supabase Auth)
-- ---------------------------------------------------------------------------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  goal text,                         -- 'cardio' | 'strength' | 'mix'
  level text,                        -- 'beginner' | 'intermediate' | 'advanced'
  age_bracket text,                  -- 'u35' | '35_44' | '45_54' | '55p'
  gender text,
  weight numeric,
  weight_unit text default 'lb',
  training_days int[] default '{0,2,4}',   -- 0=Mon .. 6=Sun
  focus_ratio int default 2,         -- 0..4, matches FOCUS_LABELS index
  intensity_idx int default 1,       -- 0=light,1=moderate,2=high
  streak int default 0,
  best_streak int default 0,
  total_workouts int default 0,
  total_distance numeric default 0,
  lang text default 'en',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table profiles add column if not exists last_counted_date date; -- last day counted toward streak/total_workouts, guards startWorkout() against double-counting a day recorded more than once
alter table profiles add column if not exists weekly_miles numeric;  -- about how many miles a week they run now -- where the plan's mileage starts
alter table profiles add column if not exists equipment text;        -- 'gym' | 'dumbbells' | 'bodyweight' -- what the plan's lifts can use
alter table profiles add column if not exists plan_start date;       -- Monday of the plan's week 0 (mileage builds week by week from here)
alter table profiles add column if not exists exercise_swaps jsonb;   -- "every workout" exercise changes: {exerciseKey: replacementKey | 'skip'}
alter table profiles add column if not exists strength_focus text;   -- the lift each week's peak lifting day builds (allround | bench | squat | deadlift | press | arms)
alter table profiles add column if not exists jog_baseline jsonb;   -- a new runner's latest longest steady jog {min, week, held}
alter table profiles add column if not exists mile_time_sec int;   -- a recent mile time (seconds) the run paces are based on
alter table profiles add column if not exists plan_start_date date;   -- the day the plan begins (today or a later date the user chose)
alter table profiles add column if not exists lift_intensity_idx int;   -- lifting's own intensity (0 light, 1 moderate, 2 high); null = same as intensity_idx (running's)
alter table profiles add column if not exists lift_split text;   -- how lifting days are split: auto | full | ppl (push/pull/legs) | bodypart (one muscle group a day), or p:<program key> (a program from workout_programs)
alter table profiles add column if not exists exercises_per_workout int;   -- how many exercises a lifting workout has, 5-10 (core included); null = Auto, by level
alter table profiles add column if not exists classes jsonb not null default '[]'::jsonb; -- weekly classes: [{id, kind, name, days (0=Mon), time 'HH:MM' or '', minutes, from, skips, at: {day: {time, minutes}}, since: {day: date}}]
alter table profiles add column if not exists own_since date; -- "Create my own workouts": from this day on no generated plan, every day open for the user's own (null = plan on)
alter table profiles add column if not exists distance_unit text; -- 'mi' | 'km': how distances are shown and typed (null = by the phone's region); everything is stored in miles

-- ---------------------------------------------------------------------------
-- workout_logs: one row per (user, calendar day) -- mirrors state.dayLog[dateKey]
-- ---------------------------------------------------------------------------
create table if not exists workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  completed_override boolean,        -- null = no manual override, true/false = explicit toggle
  planned_type text,                 -- set when the user has planned their own workout for this day
  planned_title text,                -- (today or any future date) -- overrides the auto-generated plan
  planned_detail text,
  planned_interval_rounds int,       -- only set when planned_type = 'interval'
  planned_interval_work_sec int,
  planned_interval_rest_sec int,
  created_at timestamptz default now(),
  unique (user_id, log_date)
);
alter table workout_logs add column if not exists planned_type text;
alter table workout_logs add column if not exists planned_title text;
alter table workout_logs add column if not exists planned_detail text;
alter table workout_logs add column if not exists planned_interval_rounds int;
alter table workout_logs add column if not exists planned_interval_work_sec int;
alter table workout_logs add column if not exists planned_interval_rest_sec int;
alter table workout_logs add column if not exists planned_interval_sets jsonb; -- round timer: named sets [{name, rounds, workSec, restSec}]
alter table workout_logs add column if not exists actual_run_distance numeric; -- what was actually run, from Log Performance -- distinct from the plan's prescribed distance
alter table workout_logs add column if not exists performance jsonb; -- what was logged for the day's own planned workout in Log Performance (sets/weights, distance/time, notes), shown again when it's reopened
alter table workout_logs add column if not exists planned_exercises jsonb; -- the day's own workout's exercise list, when the user built or changed it
alter table workout_logs add column if not exists missed_reason text; -- why the day's workout was missed: sick | injured | vacation | busy | rest | other | skipped (sick/injured/vacation pause the streak)
alter table workout_logs add column if not exists missed_note text;   -- the user's own note on it

-- manual_entries: free-text "+ Add a Workout" logs, children of a workout_log
create table if not exists manual_entries (
  id uuid primary key default gen_random_uuid(),
  workout_log_id uuid not null references workout_logs(id) on delete cascade,
  name text not null,
  type text,                         -- 'run' | 'strength' | 'hike' | 'other'
  volume text,
  notes text,
  created_at timestamptz default now()
);
alter table manual_entries add column if not exists distance numeric; -- cardio entries: structured distance (mi), alongside the derived `volume` display string
alter table manual_entries add column if not exists duration_min numeric; -- cardio entries: structured duration (min)
alter table manual_entries add column if not exists performance jsonb; -- same as workout_logs.performance, for a logged entry opened in Log Performance

-- ---------------------------------------------------------------------------
-- recorded_sessions: structured performance data from the real Record Workout
-- flow (the "Log Your Performance" sheet) -- this is what drives progression.
-- ---------------------------------------------------------------------------
create table if not exists recorded_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  session_type text not null,        -- 'run' | 'strength' | 'hike'
  session_title text not null,       -- e.g. "Upper Body Strength" -- stable progression key
  weight numeric,
  reps int,
  time_min numeric,
  feel text,                         -- 'easy' | 'ok' | 'hard' -- derived from `rating` below
  rating int,                        -- 1-5, given on the post-workout review (Summary screen)
  review_notes text,                 -- optional free-text note from that same review
  exercises jsonb,                   -- structured strength sessions: [{key, name, weight, reps}, ...]
  created_at timestamptz default now()
);
alter table recorded_sessions add column if not exists rating int;
alter table recorded_sessions add column if not exists review_notes text;
alter table recorded_sessions add column if not exists exercises jsonb;
alter table recorded_sessions add column if not exists distance numeric; -- run sessions: the actual distance covered

-- planned_workouts: any ADDITIONAL workout added to a day beyond the primary plan slot (which still
-- lives on workout_logs.planned_* as above) -- a day can hold several of these, each independently
-- completable/deletable, since workout_logs is one row per (user, day) and can't hold more than one
-- plan itself.
create table if not exists planned_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  session_type text not null,        -- 'run' | 'strength' | 'interval'
  title text not null,
  detail text,
  exercises jsonb,                   -- structured strength sets/reps list, same shape as a planned session's
  interval_rounds int,
  interval_work_sec int,
  interval_rest_sec int,
  completed boolean default false,
  created_at timestamptz default now()
);
alter table planned_workouts add column if not exists actual_distance numeric; -- run extras: the actual distance covered, same idea as workout_logs.actual_run_distance
alter table planned_workouts add column if not exists performance jsonb; -- same as workout_logs.performance, for an additional workout
alter table planned_workouts add column if not exists interval_sets jsonb; -- round timer: named sets [{name, rounds, workSec, restSec}]
alter table planned_workouts enable row level security;
drop policy if exists "own planned workouts" on planned_workouts;
create policy "own planned workouts" on planned_workouts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- progression_targets: current suggested target per (user, session_title). Also doubles as the
-- per-exercise progression store for structured strength sessions -- an exercise's target is saved
-- with session_key = 'strength:<exercise name>' (see exerciseProgressionKey in the app), the exact
-- same key shape a matching Personal Record writes into, so the two share one progression trail.
create table if not exists progression_targets (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_key text not null,         -- e.g. 'strength:Upper Body Strength'
  weight numeric,
  reps int,
  pace_min numeric,
  updated_at timestamptz default now(),
  primary key (user_id, session_key)
);
-- A lift of the user's own: every set from last time ([{weight, reps}, ...]), where the next one starts.
alter table progression_targets add column if not exists sets jsonb;

-- personal_records: user-entered lift PRs -- a self-reported baseline, kept as a full history
-- (not overwritten in place) so progress on a given lift can be seen over time. The app also uses
-- these to seed a starting progression target for an exercise it has no real session data for yet.
create table if not exists personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise text not null,
  value numeric not null,
  unit text default 'lb',
  created_at timestamptz default now()
);
alter table personal_records enable row level security;
drop policy if exists "own personal records" on personal_records;
create policy "own personal records" on personal_records
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- body_weights: the user's weigh-ins (Progress -> Body weight), one per day -- logging again that day
-- replaces it. The weight from setup is the first one.
create table if not exists body_weights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  weight numeric not null,
  unit text default 'lb',
  created_at timestamptz default now(),
  unique (user_id, log_date)
);
alter table body_weights enable row level security;
drop policy if exists "own body weights" on body_weights;
create policy "own body weights" on body_weights
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Strava: runs recorded on a watch (Garmin -> Strava) imported automatically.
-- strava_connections holds each user's Strava tokens. RLS is on with NO policies, so the browser can
-- never read them -- only the `strava` Edge Function (service role) can.
-- strava_activities holds runs that function pulled from Strava; the app files each one onto its day
-- and stamps applied_at so it's never imported twice. The browser may read/stamp its own rows only.
-- ---------------------------------------------------------------------------
create table if not exists strava_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  athlete_id bigint,
  athlete_name text,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  scope text,
  last_synced_at timestamptz,
  created_at timestamptz default now()
);
alter table strava_connections enable row level security;

create table if not exists strava_activities (
  id bigint primary key,             -- Strava's own activity id
  user_id uuid not null references auth.users(id) on delete cascade,
  name text,
  sport_type text,                   -- 'Run' | 'TrailRun' | 'VirtualRun'
  start_date timestamptz,
  local_date date not null,          -- the calendar day it was run on, in the runner's own time zone
  distance_m numeric,
  moving_time_s int,
  elapsed_time_s int,
  elev_gain_m numeric,               -- the watch's own climb (its barometer), in metres
  best_efforts jsonb,                -- Strava's fastest 1 mile / 5K / 10K / half / marathon, in seconds
  applied_at timestamptz,            -- set by the app once the run has been filed onto its day
  created_at timestamptz default now()
);
alter table strava_activities add column if not exists elev_gain_m numeric;
-- Strava's own fastest stretches of the run, as {"1mi": 539, "5k": 1780, ...} (seconds): the app's best
-- efforts use them instead of the run's average pace.
alter table strava_activities add column if not exists best_efforts jsonb;
-- Its route (an encoded polyline): drawn when the phone tracked only part of the way (GPS lost signal).
alter table strava_activities add column if not exists route_polyline text;
-- The watch's height along the way, from Strava's altitude stream: {d: [m along], a: [m high], loss: m}.
alter table strava_activities add column if not exists elev_profile jsonb;
-- Which activities the athlete's app takes in besides runs ('walk', 'hike', 'ride'): it says so with each sync.
alter table strava_connections add column if not exists import_kinds text[];
alter table strava_activities enable row level security;
drop policy if exists "read own strava activities" on strava_activities;
create policy "read own strava activities" on strava_activities
  for select using (auth.uid() = user_id);
drop policy if exists "mark own strava activities applied" on strava_activities;
create policy "mark own strava activities applied" on strava_activities
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- feedback: messages users send from Settings -> Send us feedback. Read them in the Supabase dashboard
-- (Table Editor -> feedback). A user can only send and see their own; `status` is for the team.
-- ---------------------------------------------------------------------------
create table if not exists feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  category text not null,            -- 'plan' | 'bug' | 'idea' | 'other'
  plan_feel text,                    -- 'too_easy' | 'just_right' | 'too_hard' (optional)
  message text,
  context jsonb,                     -- the user's plan setup when they sent it (level, focus, days, miles, ...)
  status text default 'new',         -- for the team: 'new' | 'read' | 'done'
  created_at timestamptz default now()
);
alter table feedback enable row level security;
alter table feedback add column if not exists alerted_at timestamptz; -- when the team was emailed about it (supabase/functions/feedback-alert); users can't set it
drop policy if exists "send own feedback" on feedback;
create policy "send own feedback" on feedback
  for insert with check (auth.uid() = user_id);
drop policy if exists "read own feedback" on feedback;
create policy "read own feedback" on feedback
  for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- app_errors: something that broke in the app (the error, where, which build and kind of device), sent by
-- the app itself (see reportError in index.html) so bugs are found without waiting for an email. Anyone
-- using the app can add one, signed in or not; nobody can read them from the app -- the team reads them in
-- the Supabase dashboard. Deleting an account deletes its reports.
create table if not exists app_errors (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  message text not null,
  stack text,
  source text,
  build text,
  platform text,
  screen text,
  user_agent text,
  created_at timestamptz default now()
);
alter table app_errors enable row level security;
drop policy if exists "report errors" on app_errors;
create policy "report errors" on app_errors
  for insert to anon, authenticated
  with check ((user_id is null or user_id = auth.uid())
    and length(message) <= 500 and coalesce(length(stack), 0) <= 4000 and coalesce(length(source), 0) <= 300
    and coalesce(length(user_agent), 0) <= 300);
create index if not exists app_errors_created_at on app_errors (created_at desc);

-- ---------------------------------------------------------------------------
-- altiro_public_stats(): the numbers the website shows (the welcome screen's count): how many accounts have a
-- plan. A count only -- nothing about any one person -- so anyone may ask for it.
create or replace function public.altiro_public_stats()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('plans', (select count(*) from profiles where goal is not null or own_since is not null));
$$;
revoke all on function public.altiro_public_stats() from public;
grant execute on function public.altiro_public_stats() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- ios_waitlist: emails from the welcome screen's "iPhone version coming" list, to tell them when the
-- iPhone app is out. Anyone can add one (no account needed); nobody can read the list from the app --
-- the team reads it in the Supabase dashboard. One row per email.
create table if not exists ios_waitlist (
  id bigint generated always as identity primary key,
  email text not null unique,
  lang text,
  source text,                       -- 'iphone' (an iPhone's browser) | 'web'
  created_at timestamptz default now()
);
alter table ios_waitlist enable row level security;
drop policy if exists "join ios waitlist" on ios_waitlist;
create policy "join ios waitlist" on ios_waitlist
  for insert to anon, authenticated
  with check (length(email) between 3 and 254 and position('@' in email) > 1
    and coalesce(length(lang), 0) <= 5 and coalesce(length(source), 0) <= 10);

-- ---------------------------------------------------------------------------
-- subscriptions: synced from RevenueCat webhooks. This is the source of truth
-- for whether a user's account currently has paid access ("entitlement").
-- Client code should only ever READ this table -- writes come exclusively
-- from the webhook handler using the Supabase service-role key, so a user
-- can never grant themselves access by editing client state.
-- ---------------------------------------------------------------------------
create table if not exists subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revenuecat_app_user_id text,
  entitlement text,                  -- e.g. 'pro'
  status text,                       -- 'active' | 'cancelled' (Pro until expires_at) | 'billing_issue' | 'expired' | 'lifetime' (given by hand)
  product_id text,
  store text,                        -- 'app_store' | 'play_store' | 'stripe'
  expires_at timestamptz,
  updated_at timestamptz default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security: every table is scoped to auth.uid() = user_id.
-- ---------------------------------------------------------------------------
alter table profiles enable row level security;
alter table workout_logs enable row level security;
alter table manual_entries enable row level security;
alter table recorded_sessions enable row level security;
alter table progression_targets enable row level security;
alter table subscriptions enable row level security;

drop policy if exists "own profile" on profiles;
create policy "own profile" on profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "own workout logs" on workout_logs;
create policy "own workout logs" on workout_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own manual entries" on manual_entries;
create policy "own manual entries" on manual_entries
  for all using (
    auth.uid() = (select user_id from workout_logs where id = workout_log_id)
  ) with check (
    auth.uid() = (select user_id from workout_logs where id = workout_log_id)
  );

drop policy if exists "own recorded sessions" on recorded_sessions;
create policy "own recorded sessions" on recorded_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own progression targets" on progression_targets;
create policy "own progression targets" on progression_targets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Subscriptions: users may READ their own row, but only the service role
-- (used by the RevenueCat webhook handler) can write. No insert/update/delete
-- policy is defined for the `authenticated` role, so those are denied by
-- default; the service role bypasses RLS entirely.
drop policy if exists "read own subscription" on subscriptions;
create policy "read own subscription" on subscriptions
  for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Auto-create a profile row whenever a new auth user signs up.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Workout reminders (web push). The app saves each user's reminder time, time zone and the next few
-- weeks of workouts (already worded, e.g. {"2026-10-01": {"title": "Today: Leg Day", "body": "45 min"}});
-- the workout-reminders Edge Function, run every 15 minutes by pg_cron, sends each one at its time.
-- ---------------------------------------------------------------------------
create table if not exists reminder_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  remind_at text not null default '07:00',  -- local time, "HH:MM"
  time_zone text,                           -- e.g. "America/New_York"
  lang text,
  schedule jsonb,
  last_sent_on date,                        -- the user's local date of the last reminder sent
  updated_at timestamptz default now()
);
alter table reminder_settings enable row level security;
drop policy if exists "own reminder settings" on reminder_settings;
create policy "own reminder settings" on reminder_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- One row per device (browser) that allowed notifications.
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz default now()
);
create index if not exists push_subscriptions_user_idx on push_subscriptions(user_id);
alter table push_subscriptions enable row level security;
drop policy if exists "own push subscriptions" on push_subscriptions;
create policy "own push subscriptions" on push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- The schedule (run once, in the SQL editor, with the real secret in place of <REMINDERS_CRON_SECRET> --
-- the same value as the function's REMINDERS_CRON_SECRET secret; don't commit it here):
--   create extension if not exists pg_cron;
--   create extension if not exists pg_net;
--   select cron.schedule('altiro-workout-reminders', '*/15 * * * *', $$
--     select net.http_post(
--       url := 'https://ylzyqdeciysvufpffatu.supabase.co/functions/v1/workout-reminders',
--       headers := '{"Content-Type": "application/json", "x-cron-secret": "<REMINDERS_CRON_SECRET>"}'::jsonb,
--       body := '{}'::jsonb
--     );
--   $$);
alter table profiles add column if not exists hidden_lifts jsonb;     -- lift keys taken off Progress -> Your lifts (their workouts stay logged)
alter table profiles add column if not exists first_workout_email_at timestamptz; -- when the first-workout email went out (see functions/first-workout-email): once only
alter table profiles add column if not exists welcome_email_at timestamptz; -- when the welcome email went out (same function): once only. (On the live database welcome-email.sql adds it, marking the accounts there already.)
alter table profiles add column if not exists thank_you_due_at timestamptz; -- when to send the one-time thank-you email (see thank-you-email.sql); null = not at all
alter table profiles add column if not exists thank_you_email_at timestamptz; -- when it went out
alter table profiles add column if not exists email_opt_out boolean not null default false; -- unsubscribed from those emails
alter table profiles add column if not exists reminder_emails_sent smallint not null default 0; -- reminders sent after it, every 3 days (up to 4)
alter table profiles add column if not exists last_reminder_email_at timestamptz; -- when the last reminder went out
alter table profiles add column if not exists badges jsonb;           -- earned badges {id: date} and best-effort top threes (see checkBadges)
alter table profiles add column if not exists hard_run_day smallint;  -- the weekday (0 = Monday) for the week's faster run, or null: the plan picks
alter table profiles add column if not exists long_run_day smallint;  -- the same, for the long run
alter table profiles add column if not exists run_lift_days smallint[];  -- training days (0 = Monday) that get a lifting workout as well as the run
alter table profiles add column if not exists run_lift_skips text[];  -- dates (YYYY-MM-DD) whose run + lift day lifting workout was taken off
alter table profiles add column if not exists tester boolean default false;  -- a tester account: can preview the free version in Settings
alter table profiles add column if not exists picture text;  -- the profile picture's file, '<user id>/<id>.jpg' (the storage and its rules: profile-picture.sql)

-- Promo codes for friends who promote Altiro: supabase/promo-codes.sql (run it on its own; docs/promo-codes.md).
