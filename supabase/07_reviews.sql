-- Reviews: a 1–5 star rating and an optional comment, one per rider per route.
-- Each route keeps its average rating and counts up to date (for the feed's ⭐ 4.6 (124) · 💬 48).
-- Run once after 06_route_start.sql: SQL Editor → New query → paste → Run.

alter table public.routes
	add column rating_avg numeric(2, 1),
	add column rating_count integer not null default 0,
	add column comment_count integer not null default 0;

create table public.reviews (
	route_id uuid not null references public.routes (id) on delete cascade,
	user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
	rating smallint not null check (rating between 1 and 5),
	comment text not null default '' check (char_length(comment) <= 500),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	primary key (route_id, user_id)
);

create index reviews_user_idx on public.reviews (user_id, updated_at desc);

alter table public.reviews enable row level security;

-- The routes check runs under the routes policy, so you only see reviews of routes you can see.
create policy "See reviews of routes you can see"
	on public.reviews for select to authenticated
	using (exists (select 1 from public.routes r where r.id = route_id));

create policy "Review other people's routes you can see"
	on public.reviews for insert to authenticated
	with check (
		user_id = auth.uid()
		and exists (select 1 from public.routes r where r.id = route_id and r.user_id <> auth.uid())
	);

create policy "Edit your own reviews"
	on public.reviews for update to authenticated
	using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "Delete your own reviews"
	on public.reviews for delete to authenticated
	using (user_id = auth.uid());

-- Recount a route's rating summary whenever one of its reviews changes.
create function public.update_route_rating()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
	rid uuid := coalesce(new.route_id, old.route_id);
begin
	update public.routes r
	set
		rating_avg = s.avg_rating,
		rating_count = s.n,
		comment_count = s.comments
	from (
		select
			round(avg(rating), 1) as avg_rating,
			count(*) as n,
			count(*) filter (where comment <> '') as comments
		from public.reviews
		where route_id = rid
	) s
	where r.id = rid;
	return null;
end;
$$;

create trigger reviews_route_rating
	after insert or update or delete on public.reviews
	for each row execute function public.update_route_rating();
