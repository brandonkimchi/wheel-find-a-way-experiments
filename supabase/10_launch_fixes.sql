-- Launch fixes: stop people faking stats, and let them delete their data.
-- Run once after 09_avatars.sql: SQL Editor → New query → paste → Run.

-- ── 1. Only the columns the app edits can be edited ─────────────────────────
-- Row rules (RLS) already limit you to your own rows, but within them every column
-- was writable through the API: you could set your own total_km, or a route's
-- rating average. Database triggers still update those (they run as the owner).

-- Profiles: created by the sign-up trigger; you may change only your name and photo.
revoke insert, update on public.profiles from anon, authenticated;
grant update (username, avatar_url) on public.profiles to authenticated;

-- Routes: you create them with their line and stats, and may only share/unshare after.
-- (user_id is filled in automatically; rating columns are kept by the reviews trigger.)
revoke insert, update on public.routes from anon, authenticated;
grant insert (kind, name, waypoints, coordinates, steps, distance_m, duration_s, is_public)
	on public.routes to authenticated;
grant update (is_public) on public.routes to authenticated;

-- A recorded ride longer than 500 km in one go isn't real; cap it so nobody can
-- inflate their km total with one fake ride.
alter table public.routes
	add constraint routes_distance_sane check (distance_m <= 500000);

-- ── 2. Delete your account ──────────────────────────────────────────────────
-- Removes the login itself; everything else (profile, routes, reviews, bookmarks,
-- follows, hazard reports and answers, visit history) is deleted with it through
-- "on delete cascade". The app removes your profile photo files first.
create function public.delete_my_account()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
	if auth.uid() is null then
		raise exception 'Not logged in';
	end if;
	delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account from public, anon;
grant execute on function public.delete_my_account to authenticated;
