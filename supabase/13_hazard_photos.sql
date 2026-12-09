-- Hazard photos: every new report comes with a photo of the hazard, so other riders
-- can see what it is and how bad it is. Also stops new "Bad Weather" reports (the app
-- no longer offers it; old ones stay valid until they expire).
-- Run once after 12_route_details.sql: SQL Editor → New query → paste → Run.

alter table public.hazards add column photo_url text;

-- hazard_status is built from h.*, and a view's columns are fixed when it's created,
-- so rebuild it to include photo_url. (Same rules as 05_hazard_rule.sql.)
drop view public.hazard_status;
create view public.hazard_status with (security_invoker = true) as
select
	h.*,
	count(v.hazard_id) filter (where v.still_there) as yes_votes,
	count(v.hazard_id) filter (where not v.still_there) as no_votes,
	greatest(h.created_at, max(v.created_at) filter (where v.still_there)) as last_seen_at,
	(
		greatest(h.created_at, max(v.created_at) filter (where v.still_there))
			> now() - interval '3 days'
		and count(v.hazard_id) filter (where not v.still_there)
			<= count(v.hazard_id) filter (where v.still_there)
	) as active
from public.hazards h
left join public.hazard_votes v on v.hazard_id = h.id
group by h.id;

-- New reports need a photo and can't be Bad Weather. "not valid" leaves the
-- reports made before this alone.
alter table public.hazards
	add constraint hazards_new_need_photo check (photo_url is not null) not valid,
	add constraint hazards_no_new_weather check (kind <> 'bad_weather') not valid;

-- Public bucket so photos load without signing each request; 5 MB, images only.
-- (The app shrinks photos to at most 1280 px before uploading, about 150–300 KB.)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
	'hazard-photos',
	'hazard-photos',
	true,
	5242880,
	array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Each user may only add or delete files in their own folder: hazard-photos/<user id>/…
create policy "Upload your own hazard photos"
	on storage.objects for insert to authenticated
	with check (bucket_id = 'hazard-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Delete your own hazard photos"
	on storage.objects for delete to authenticated
	using (bucket_id = 'hazard-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Deleting needs to see the file. Public reads go through the public URL instead.
create policy "See your own hazard photo files"
	on storage.objects for select to authenticated
	using (bucket_id = 'hazard-photos' and (storage.foldername(name))[1] = auth.uid()::text);
