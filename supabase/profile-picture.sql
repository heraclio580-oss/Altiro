-- The user's own profile picture (Settings, and the corner of Home): one each, only they see it.
-- Run this once in Supabase -> SQL Editor. Safe to run again. The app shows nothing about it until it's there.
-- Deploy the delete-account function first: it deletes the picture along with the account.

-- Where the file is: "<user id>/<picture id>.jpg" (null: none, the letter of their name).
alter table public.profiles add column if not exists picture text;
alter table public.profiles drop constraint if exists profiles_picture_own;
alter table public.profiles add constraint profiles_picture_own
  check (picture is null or (picture like id::text || '/%' and length(picture) <= 120));

-- The files: a private folder, small JPEGs only (the app cuts and shrinks the picture before sending it).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-pictures', 'profile-pictures', false, 524288, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- A new one is sent before the old one goes, so there's room for a few, never more (the storage can't be filled up).
create or replace function public.profile_pictures_room() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 4 from storage.objects o
  where o.bucket_id = 'profile-pictures' and (storage.foldername(o.name))[1] = auth.uid()::text
$$;
revoke all on function public.profile_pictures_room() from public, anon;
grant execute on function public.profile_pictures_room() to authenticated;

-- Each person sees, adds and deletes only what's in their own folder.
drop policy if exists "own profile picture: see" on storage.objects;
create policy "own profile picture: see" on storage.objects for select to authenticated
  using (bucket_id = 'profile-pictures' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own profile picture: add" on storage.objects;
create policy "own profile picture: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-pictures' and (storage.foldername(name))[1] = auth.uid()::text and public.profile_pictures_room());
drop policy if exists "own profile picture: delete" on storage.objects;
create policy "own profile picture: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-pictures' and (storage.foldername(name))[1] = auth.uid()::text);

select 'Profile pictures are ready' as result;
