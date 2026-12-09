-- Hazards, part 3:
--   1. New reports need a short description, and the reporter can edit it later.
--   2. Riding straight through a reported closure or construction counts as a sign
--      it's gone. Two different riders doing it takes the report off the map.
--      Choosing Reroute around it counts as a sign it's still there.
-- Run once after 16_route_tags.sql: SQL Editor → New query → paste → Run.

-- ── 1. Descriptions ────────────────────────────────────────────────────────
-- "not valid" leaves the reports made before this alone.
alter table public.hazards
	add constraint hazards_new_need_description
	check (char_length(btrim(description)) >= 3) not valid;

-- The reporter may change the description, and nothing else (not the type, spot or photo).
revoke update on public.hazards from anon, authenticated;
grant update (description) on public.hazards to authenticated;

create policy "Edit the description of your own reports"
	on public.hazards for update to authenticated
	using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── 2. What riders did at a hazard ─────────────────────────────────────────
-- One row per rider per hazard: their latest outcome. Only the outcome is kept,
-- never the GPS track.
--   passed   = rode straight through the spot at riding speed while navigating
--   rerouted = chose Reroute to go around it
create table public.hazard_passes (
	hazard_id uuid not null references public.hazards (id) on delete cascade,
	user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
	outcome text not null check (outcome in ('passed', 'rerouted')),
	created_at timestamptz not null default now(),
	primary key (hazard_id, user_id)
);

alter table public.hazard_passes enable row level security;

create policy "Signed-in users can see what riders did"
	on public.hazard_passes for select to authenticated using (true);

create policy "Record your own outcome"
	on public.hazard_passes for insert to authenticated with check (user_id = auth.uid());

create policy "Change your own outcome"
	on public.hazard_passes for update to authenticated
	using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── The map's view of each hazard, rebuilt with the new signals ────────────
-- A hazard stays on the map until
--   * nobody has seen it for 3 days (reported, answered "Yes", or rerouted around), or
--   * "No" answers outnumber "Yes" answers, or
--   * it's a closure or construction and 2 different riders (not the reporter) rode
--     straight through it since it was last confirmed.
-- (Riding through a pothole or debris doesn't mean it's gone, so that rule is only
-- for the two kinds that block the way.)
drop view public.hazard_status;
create view public.hazard_status with (security_invoker = true) as
select
	h.*,
	coalesce(v.yes_votes, 0) as yes_votes,
	coalesce(v.no_votes, 0) as no_votes,
	greatest(h.created_at, v.last_yes, r.last_reroute) as last_seen_at,
	coalesce(p.passed, 0) as passed_since,
	(
		greatest(h.created_at, v.last_yes, r.last_reroute) > now() - interval '3 days'
		and coalesce(v.no_votes, 0) <= coalesce(v.yes_votes, 0)
		and not (h.kind in ('closure', 'construction') and coalesce(p.passed, 0) >= 2)
	) as active
from public.hazards h
left join lateral (
	select
		count(*) filter (where still_there) as yes_votes,
		count(*) filter (where not still_there) as no_votes,
		max(created_at) filter (where still_there) as last_yes
	from public.hazard_votes
	where hazard_id = h.id
) v on true
left join lateral (
	select max(created_at) as last_reroute
	from public.hazard_passes
	where hazard_id = h.id and outcome = 'rerouted'
) r on true
left join lateral (
	select count(*) as passed
	from public.hazard_passes
	where hazard_id = h.id
		and outcome = 'passed'
		and user_id <> h.user_id
		and created_at > greatest(h.created_at, v.last_yes, r.last_reroute)
) p on true;
