-- The user's own pictures of an exercise (Log Performance -> ⋯ -> Pictures): up to 3 each, only they see them.
-- Run this once in Supabase -> SQL Editor. Safe to run again. The app shows nothing about pictures until it's there.
-- Deploy the delete-account function first: it deletes the pictures along with the account.

-- One row per picture. exercises: the lift names it's shown for, in small letters (renaming an exercise adds the
-- new name). path: where the file is, "<user id>/<picture id>.jpg".
create table if not exists public.exercise_pictures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exercises text[] not null check (cardinality(exercises) between 1 and 20 and length(array_to_string(exercises, '')) <= 4000),
  label text not null default '' check (length(label) <= 60),
  path text not null unique check (path like user_id::text || '/%' and length(path) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists exercise_pictures_user on public.exercise_pictures (user_id);
alter table public.exercise_pictures enable row level security;
revoke all on public.exercise_pictures from anon;
grant select, insert, update, delete on public.exercise_pictures to authenticated;
drop policy if exists "own exercise pictures" on public.exercise_pictures;
create policy "own exercise pictures" on public.exercise_pictures
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- At most 3 for an exercise, and 300 for an account (so the storage can't be filled up).
create or replace function public.exercise_pictures_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('exercise_pictures:' || new.user_id::text));
  if (select count(*) from public.exercise_pictures p where p.user_id = new.user_id) >= 300 then
    raise exception 'too many pictures' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(new.exercises) n
             where (select count(*) from public.exercise_pictures p where p.user_id = new.user_id and n = any(p.exercises)) >= 3) then
    raise exception 'too many pictures of this exercise' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.exercise_pictures_limit() from public, anon, authenticated;
drop trigger if exists exercise_pictures_limit on public.exercise_pictures;
create trigger exercise_pictures_limit before insert on public.exercise_pictures
  for each row execute function public.exercise_pictures_limit();

-- A picture's owner and file never change.
create or replace function public.exercise_pictures_fixed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id or new.path <> old.path then raise exception 'not allowed' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists exercise_pictures_fixed on public.exercise_pictures;
create trigger exercise_pictures_fixed before update on public.exercise_pictures
  for each row execute function public.exercise_pictures_fixed();

-- The files: a private folder, small JPEGs only (the app shrinks each picture before sending it).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exercise-pictures', 'exercise-pictures', false, 1572864, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Each person sees, adds and deletes only what's in their own folder, and adds only a file that has its row above
-- (which is what keeps to the limits).
drop policy if exists "own exercise pictures: see" on storage.objects;
create policy "own exercise pictures: see" on storage.objects for select to authenticated
  using (bucket_id = 'exercise-pictures' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own exercise pictures: add" on storage.objects;
create policy "own exercise pictures: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'exercise-pictures' and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.exercise_pictures p where p.path = objects.name and p.user_id = auth.uid()));
drop policy if exists "own exercise pictures: delete" on storage.objects;
create policy "own exercise pictures: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'exercise-pictures' and (storage.foldername(name))[1] = auth.uid()::text);

select 'Exercise pictures are ready' as result;
