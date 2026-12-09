-- Hazards, part 4: riders who aren't logged in can see hazards too, so they get the
-- pins, the "closure ahead" warnings and the reroute around it while navigating.
-- Reporting, answering "Is it still there?" and everything else still needs a login.
-- Run once after 17_hazard_clearing.sql: SQL Editor → New query → paste → Run.

-- The reports themselves (no names or emails in this table: user_id only).
drop policy "Signed-in users can see hazards" on public.hazards;
create policy "Anyone can see hazards"
	on public.hazards for select to anon, authenticated using (true);

-- The map's view counts answers and pass-throughs to decide which hazards are still
-- on the map. It runs with the reader's rights (security_invoker), so guests need to
-- see those rows too or every hazard would look unconfirmed to them.
drop policy "Signed-in users can see answers" on public.hazard_votes;
create policy "Anyone can see answers"
	on public.hazard_votes for select to anon, authenticated using (true);

drop policy "Signed-in users can see what riders did" on public.hazard_passes;
create policy "Anyone can see what riders did"
	on public.hazard_passes for select to anon, authenticated using (true);

-- Reading only. (Writes stay as they were: insert/update/delete need a login.)
grant select on public.hazards, public.hazard_votes, public.hazard_passes, public.hazard_status
	to anon;
