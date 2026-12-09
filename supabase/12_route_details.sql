-- Editable route details: rename a route you own and give it a description.
-- Run once after 11_notifications.sql: SQL Editor → New query → paste → Run.

alter table public.routes
	add column description text not null default ''
	check (char_length(description) <= 500);

-- 10_launch_fixes.sql only lets owners change is_public; also allow the name and
-- description. "Edit your own routes" (02_routes.sql) still limits it to your rows.
grant update (name, description) on public.routes to authenticated;
-- so a description can be given when the route is first saved, too
grant insert (description) on public.routes to authenticated;
