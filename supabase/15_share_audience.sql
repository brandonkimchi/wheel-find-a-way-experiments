-- Who a route is shared with: only you, your followers, or the whole community.
-- Replaces the on/off "Share to community" switch (is_public).
-- Run once after 14_png_jpg_only.sql: SQL Editor → New query → paste → Run.

-- 1. The new setting, filled in from the old switch.
alter table public.routes
	add column visibility text not null default 'private'
	check (visibility in ('private', 'followers', 'public'));

update public.routes set visibility = 'public' where is_public;

-- 2. is_public becomes a read-only copy (true = shared with the community), so
--    anything still reading it keeps working. The old policy and index use the
--    column, so they're dropped first and rebuilt below.
drop policy "See your own routes and shared ones" on public.routes;
drop index public.routes_feed_idx;
alter table public.routes drop column is_public;
alter table public.routes
	add column is_public boolean generated always as (visibility = 'public') stored;

create index routes_feed_idx on public.routes (created_at desc) where visibility <> 'private';

-- 3. Who can see a route: its owner, everyone (community), or the owner's
--    followers (followers only). Reviews follow along: their policies only show
--    reviews of routes you can see (07_reviews.sql).
create policy "See your own routes and the ones shared with you"
	on public.routes for select to authenticated
	using (
		user_id = auth.uid()
		or visibility = 'public'
		or (
			visibility = 'followers'
			and exists (
				select 1 from public.follows f
				where f.follower_id = auth.uid() and f.following_id = routes.user_id
			)
		)
	);

-- 4. Column permissions (10_launch_fixes.sql listed is_public, which is now
--    computed): you set who sees your route when you save it and can change it later.
grant insert (visibility) on public.routes to authenticated;
grant update (visibility) on public.routes to authenticated;
