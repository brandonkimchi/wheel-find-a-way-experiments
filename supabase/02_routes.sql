-- Saved routes: recorded rides, planned routes, and bookmarks of community routes.
-- Run once after schema.sql: SQL Editor → New query → paste → Run.

create table public.routes (
	id uuid primary key default gen_random_uuid(),
	-- references profiles (not auth.users) so the API can join the author's username
	user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
	kind text not null check (kind in ('recorded', 'planned')),
	name text not null check (char_length(name) between 1 and 120),
	-- planned stops A, B, C… as [{ name, coord: [lng, lat] }]; empty for recorded rides
	waypoints jsonb not null default '[]',
	-- the line as [[lng, lat], …]
	coordinates jsonb not null,
	-- turn-by-turn steps for navigation; empty for recorded rides
	steps jsonb not null default '[]',
	distance_m numeric not null check (distance_m >= 0),
	duration_s numeric not null check (duration_s >= 0),
	-- shared to the community feed
	is_public boolean not null default false,
	created_at timestamptz not null default now()
);

create index routes_feed_idx on public.routes (created_at desc) where is_public;
create index routes_owner_idx on public.routes (user_id, kind, created_at desc);

alter table public.routes enable row level security;

create policy "See your own routes and shared ones"
	on public.routes for select to authenticated
	using (is_public or user_id = auth.uid());

create policy "Create your own routes"
	on public.routes for insert to authenticated
	with check (user_id = auth.uid());

create policy "Edit your own routes"
	on public.routes for update to authenticated
	using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "Delete your own routes"
	on public.routes for delete to authenticated
	using (user_id = auth.uid());

-- Bookmarks ("Community" tab).
create table public.saved_routes (
	user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
	route_id uuid not null references public.routes (id) on delete cascade,
	created_at timestamptz not null default now(),
	primary key (user_id, route_id)
);

alter table public.saved_routes enable row level security;

create policy "See your own bookmarks"
	on public.saved_routes for select to authenticated
	using (user_id = auth.uid());

-- The routes check runs under the routes policy, so you can only bookmark routes you can see.
create policy "Bookmark routes you can see"
	on public.saved_routes for insert to authenticated
	with check (user_id = auth.uid() and exists (select 1 from public.routes r where r.id = route_id));

create policy "Remove your own bookmarks"
	on public.saved_routes for delete to authenticated
	using (user_id = auth.uid());

-- Keep profiles.total_km equal to the sum of the user's recorded rides.
create function public.update_total_km()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
	uid uuid := coalesce(new.user_id, old.user_id);
begin
	update public.profiles
	set total_km = coalesce(
		(select sum(distance_m) / 1000 from public.routes where user_id = uid and kind = 'recorded'),
		0
	)
	where id = uid;
	return null;
end;
$$;

create trigger routes_total_km
	after insert or delete on public.routes
	for each row execute function public.update_total_km();
