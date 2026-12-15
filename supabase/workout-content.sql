-- Workout content kept in the database instead of the app's code (see docs/workout-content.md): exercises
-- and coaches' programs the app reads at start and keeps on the phone, so new ones go live without an app
-- update. Run once in Supabase -> SQL Editor. Safe to run again.
--
-- Only rows with approved = true reach the app (a program or exercise can be filled in and checked first).
-- Users can read approved rows and nothing else; changes are made here, in the SQL Editor.

-- An exercise. Its key is the name the app knows it by (in English, as in the app's own list); a key the
-- app already has updates that exercise's names, cues and photos only (its sets, reps and weights stay the
-- app's, so nobody's plan shifts).
create table if not exists public.workout_exercises (
  key text primary key check (char_length(key) between 2 and 60),
  name_en text not null,
  name_es text not null,
  movement text,                          -- the app's movement it swaps with (grip, armstrength, biceps...)
  substitute text,                        -- the exercise to do instead without the equipment (its key)
  equipment text[] not null default '{}', -- gym, dumbbells, kettlebells, bodyweight
  sets int not null default 3 check (sets between 1 and 10),
  reps int check (reps between 1 and 100),
  duration_sec int check (duration_sec between 5 and 600), -- a hold: seconds instead of reps
  seed_factor numeric check (seed_factor > 0 and seed_factor <= 3), -- starting weight, as a share of the lifter's level weight
  bodyweight boolean not null default false,
  min_level text check (min_level in ('beginner', 'intermediate', 'advanced')),
  cues_en text[] not null default '{}',   -- short form cues, in order
  cues_es text[] not null default '{}',
  photo_start text,                       -- the start and end photos (web addresses: the exercise-photos folder)
  photo_end text,
  photo_ratio numeric check (photo_ratio > 0), -- width / height of the photos
  in_rotation boolean not null default false,  -- also offered in everyone's generated plans for its movement
  approved boolean not null default false,
  updated_at timestamptz not null default now(),
  check (reps is not null or duration_sec is not null)
);

-- A coach's program: a lifting split people can pick. days = the workouts in order, each
-- {"title_en", "title_es", "minutes", "legs": true|false, "exercises": [{"key", "sets", "reps" | "duration_sec", "lvl"}]}
-- (lvl 1 = intermediate and up, 2 = advanced only; leave it out for everyone). An exercise key can be one
-- of the app's own or one from workout_exercises.
create table if not exists public.workout_programs (
  key text primary key check (key ~ '^[a-z0-9-]{2,40}$'),
  name_en text not null,
  name_es text not null,
  by_name text,                           -- the coach, credited on the program
  by_url text,                            -- their coaching page
  pro boolean not null default true,      -- part of Altiro Pro
  days jsonb not null check (jsonb_typeof(days) = 'array' and jsonb_array_length(days) between 1 and 7),
  modes text[] not null default '{plan,addon}', -- plan: a lifting split to follow; addon: added on top of someone's own plan
  addon_days int check (addon_days between 1 and 7),  -- as an add-on: suggested sessions a week
  addon_skips text[] not null default '{}',     -- as an add-on: movements the plan's own lifting leaves out that day (arms, biceps, armstrength, grip...)
  sort int not null default 100,
  approved boolean not null default false,
  updated_at timestamptz not null default now()
);

create or replace function public.workout_content_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;
drop trigger if exists workout_exercises_touch on public.workout_exercises;
create trigger workout_exercises_touch before update on public.workout_exercises for each row execute function public.workout_content_touch();
drop trigger if exists workout_programs_touch on public.workout_programs;
create trigger workout_programs_touch before update on public.workout_programs for each row execute function public.workout_content_touch();

alter table public.workout_exercises add column if not exists substitute text; -- (tables made before it)
alter table public.workout_programs add column if not exists modes text[] not null default '{plan,addon}';
alter table public.workout_programs add column if not exists addon_days int check (addon_days between 1 and 7);
alter table public.workout_programs add column if not exists addon_skips text[] not null default '{}';
-- Someone's add-on program and its days, kept with their profile.
alter table public.profiles add column if not exists addon_program jsonb;
alter table public.workout_exercises enable row level security;
alter table public.workout_programs enable row level security;
drop policy if exists "approved exercises" on public.workout_exercises;
create policy "approved exercises" on public.workout_exercises for select using (approved);
drop policy if exists "approved programs" on public.workout_programs;
create policy "approved programs" on public.workout_programs for select using (approved);
revoke all on public.workout_exercises, public.workout_programs from anon, authenticated;
grant select on public.workout_exercises, public.workout_programs to anon, authenticated;

-- Everything the app needs, in one call: the approved exercises and programs, and when they last changed.
create or replace function public.workout_content()
returns json language sql stable security invoker set search_path = public as $$
  select json_build_object(
    'exercises', coalesce((select json_agg(e order by e.key) from (
      select key, name_en, name_es, movement, substitute, equipment, sets, reps, duration_sec, seed_factor, bodyweight, min_level,
             cues_en, cues_es, photo_start, photo_end, photo_ratio, in_rotation
      from workout_exercises where approved) e), '[]'::json),
    'programs', coalesce((select json_agg(p order by p.sort, p.key) from (
      select key, name_en, name_es, by_name, by_url, pro, days, modes, addon_days, addon_skips, sort from workout_programs where approved) p), '[]'::json),
    'version', (select max(t) from (select max(updated_at) t from workout_exercises where approved
                                     union all select max(updated_at) from workout_programs where approved) v)
  );
$$;
revoke all on function public.workout_content() from public;
grant execute on function public.workout_content() to anon, authenticated;

-- The photos: a public folder (Storage -> exercise-photos). Upload there, then copy each photo's public
-- address into photo_start / photo_end.
insert into storage.buckets (id, name, public) values ('exercise-photos', 'exercise-photos', true)
on conflict (id) do update set public = true;
