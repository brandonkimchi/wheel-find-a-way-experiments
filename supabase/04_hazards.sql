-- Hazard reports on the map, and other riders confirming whether they're still there.
-- Run once after 03_follows.sql: SQL Editor → New query → paste → Run.

create table public.hazards (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
	kind text not null
		check (kind in ('hazard', 'closure', 'construction', 'map_issue', 'bad_weather', 'other')),
	description text not null default '' check (char_length(description) <= 280),
	lng double precision not null check (lng between -180 and 180),
	lat double precision not null check (lat between -90 and 90),
	created_at timestamptz not null default now()
);

create index hazards_place_idx on public.hazards (lat, lng);
create index hazards_owner_idx on public.hazards (user_id, created_at desc);

alter table public.hazards enable row level security;

create policy "Signed-in users can see hazards"
	on public.hazards for select to authenticated using (true);

create policy "Report hazards as yourself"
	on public.hazards for insert to authenticated with check (user_id = auth.uid());

create policy "Delete your own reports"
	on public.hazards for delete to authenticated using (user_id = auth.uid());

-- "Is the hazard still there?" answers: one per rider per hazard (they can change it).
create table public.hazard_votes (
	hazard_id uuid not null references public.hazards (id) on delete cascade,
	user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
	still_there boolean not null,
	created_at timestamptz not null default now(),
	primary key (hazard_id, user_id)
);

alter table public.hazard_votes enable row level security;

create policy "Signed-in users can see answers"
	on public.hazard_votes for select to authenticated using (true);

create policy "Answer as yourself"
	on public.hazard_votes for insert to authenticated with check (user_id = auth.uid());

create policy "Change your own answer"
	on public.hazard_votes for update to authenticated
	using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Each hazard with its answers. A hazard stays on the map until
--   * nobody has seen it for 3 days (reported or answered "Yes"), or
--   * "No" answers outnumber "Yes" answers (so one "No" clears an unconfirmed report,
--     but a report someone confirmed needs two).
-- security_invoker: the view follows the RLS rules of whoever queries it.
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
