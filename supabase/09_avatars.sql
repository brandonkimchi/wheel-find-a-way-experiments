-- Profile photos: a public "avatars" storage bucket, one folder per user.
-- Run once after 08_places.sql: SQL Editor → New query → paste → Run.

alter table public.profiles add column avatar_url text;

-- Public so photos load without signing in each request; 2 MB, images only.
-- (The app shrinks photos to 256×256 before uploading, so they're tiny anyway.)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Each user may only add, replace or delete files in their own folder: avatars/<user id>/…
create policy "Upload your own avatar"
	on storage.objects for insert to authenticated
	with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Replace your own avatar"
	on storage.objects for update to authenticated
	using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Delete your own avatar"
	on storage.objects for delete to authenticated
	using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Listing your own folder (to clean up old photos). Public reads of the images
-- themselves go through the public URL and don't need a policy.
create policy "List your own avatar files"
	on storage.objects for select to authenticated
	using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
