-- Following, like Strava: follow anyone without approval.
-- "Friends" are people who follow each other.
-- Run once after 02_routes.sql: SQL Editor → New query → paste → Run.

create table public.follows (
	follower_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
	following_id uuid not null references public.profiles (id) on delete cascade,
	created_at timestamptz not null default now(),
	primary key (follower_id, following_id),
	check (follower_id <> following_id)
);

-- "who follows me" lookups (the primary key already covers "who do I follow")
create index follows_following_idx on public.follows (following_id);

alter table public.follows enable row level security;

create policy "Signed-in users can see who follows whom"
	on public.follows for select to authenticated
	using (true);

create policy "Follow people as yourself"
	on public.follows for insert to authenticated
	with check (follower_id = auth.uid());

create policy "Unfollow people as yourself"
	on public.follows for delete to authenticated
	using (follower_id = auth.uid());
