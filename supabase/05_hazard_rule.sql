-- Update to 04_hazards.sql: a report leaves the map once "No" answers outnumber "Yes".
-- Before, "No" had to outnumber "Yes" by 2, so one "No" never cleared anything.
-- Run once: SQL Editor → New query → paste → Run. (Not needed on a fresh setup that ran
-- the current 04_hazards.sql.)

-- Each hazard with its answers. A hazard stays on the map until
--   * nobody has seen it for 3 days (reported or answered "Yes"), or
--   * "No" answers outnumber "Yes" answers (so one "No" clears an unconfirmed report,
--     but a report someone confirmed needs two).
-- security_invoker: the view follows the RLS rules of whoever queries it.
create or replace view public.hazard_status with (security_invoker = true) as
select
	h.*,
	count(v.hazard_id) filter (where v.still_there) as yes_votes,
	count(v.hazard_id) filter (where not v.still_there) as no_votes,
	greatest(h.created_at, max(v.created_at) filter (where v.still_there)) as last_seen_at,
	(
		greatest(h.created_at, max(v.created_at) filter (where v.still_there))
			> now() - interval '3 days'
		and count(v.hazard_id) filter (where not v.still_there)
			<= count(v.hazard_id) filter (where v.still_there)
	) as active
from public.hazards h
left join public.hazard_votes v on v.hazard_id = h.id
group by h.id;
