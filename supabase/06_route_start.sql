-- Where each route starts, as plain columns, so "routes near me" (Follow Route)
-- can be found with a quick box search instead of reading every route's line.
-- Filled in automatically from the first point of `coordinates`, including old routes.
-- Run once after 05_hazard_rule.sql: SQL Editor → New query → paste → Run.

alter table public.routes
	add column start_lng double precision
		generated always as ((coordinates -> 0 ->> 0)::double precision) stored,
	add column start_lat double precision
		generated always as ((coordinates -> 0 ->> 1)::double precision) stored;

create index routes_start_idx on public.routes (start_lat, start_lng);
