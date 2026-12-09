-- Route tags: what a route is about (Scenic, Park connector, Commute…), picked by
-- its owner from a fixed list, so the feed can count and filter by them.
-- Run once after 15_share_audience.sql: SQL Editor → New query → paste → Run.

alter table public.routes
	add column tags text[] not null default '{}'
	-- only known tags (the app's ROUTE_TAGS list), at most 5 per route
	check (
		tags <@ array[
			'scenic', 'park_connector', 'commute', 'leisure', 'family',
			'beginner', 'workout', 'food', 'nature', 'night'
		]::text[]
		and cardinality(tags) <= 5
	);

-- Feed filters look routes up by tag.
create index routes_tags_idx on public.routes using gin (tags);

-- Owners set tags when saving a route or later from its page.
grant insert (tags) on public.routes to authenticated;
grant update (tags) on public.routes to authenticated;
