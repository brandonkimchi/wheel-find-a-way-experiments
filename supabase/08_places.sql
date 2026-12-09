-- Places you navigate to: your "Recent" list, and (anonymously, in total) "Popular Spots".
-- Run once after 07_reviews.sql: SQL Editor → New query → paste → Run.

create table public.place_visits (
	id bigint generated always as identity primary key,
	user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
	name text not null check (char_length(name) between 1 and 120),
	lng double precision not null check (lng between -180 and 180),
	lat double precision not null check (lat between -90 and 90),
	-- the route planned to it, for "25 min ride · 9 km" in Recent
	distance_m numeric check (distance_m >= 0),
	duration_s numeric check (duration_s >= 0),
	created_at timestamptz not null default now()
);

create index place_visits_user_idx on public.place_visits (user_id, created_at desc);
create index place_visits_place_idx on public.place_visits (lat, lng);

alter table public.place_visits enable row level security;

-- Your history is private: nobody else can read your visits.
create policy "See your own visits"
	on public.place_visits for select to authenticated using (user_id = auth.uid());

create policy "Record your own visits"
	on public.place_visits for insert to authenticated with check (user_id = auth.uid());

create policy "Clear your own visits"
	on public.place_visits for delete to authenticated using (user_id = auth.uid());

-- Popular destinations within `km` of a point, counted across everyone.
-- Runs with owner rights (it reads all visits) but only returns totals, and only
-- places at least 2 different riders went to, so nobody's personal spots leak.
-- Visits within ~100 m of each other count as the same place.
create function public.popular_places(at_lng double precision, at_lat double precision, km double precision default 10)
returns table (name text, lng double precision, lat double precision, riders bigint, visits bigint)
language sql
stable
security definer set search_path = ''
as $$
	select
		mode() within group (order by v.name) as name,
		avg(v.lng) as lng,
		avg(v.lat) as lat,
		count(distinct v.user_id) as riders,
		count(*) as visits
	from public.place_visits v
	where v.created_at > now() - interval '90 days'
		and v.lat between at_lat - km / 111.32 and at_lat + km / 111.32
		and v.lng between at_lng - km / (111.32 * cos(radians(at_lat)))
			and at_lng + km / (111.32 * cos(radians(at_lat)))
	group by round(v.lng::numeric, 3), round(v.lat::numeric, 3)
	having count(distinct v.user_id) >= 2
	order by riders desc, visits desc
	limit 10;
$$;

revoke all on function public.popular_places from public, anon;
grant execute on function public.popular_places to authenticated;
