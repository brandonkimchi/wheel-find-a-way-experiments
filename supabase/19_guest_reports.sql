-- Guests can report hazards, and the usability test's "report, then undo" task is timed.
-- Run once after 18_guest_hazards.sql: SQL Editor → New query → paste → Run.
--
-- ALSO (not SQL, in the Supabase dashboard):
--   1. Authentication → Sign In / Providers → turn on "Allow anonymous sign-ins".
--      A guest who sends a report gets an invisible guest account (profile
--      "guest_…"), so the report is theirs and they can undo it. Every existing
--      rule (report as yourself, delete your own) then works for them unchanged.
--   2. Authentication → Rate Limits → raise "anonymous sign-ins" (default 30 an hour
--      per IP address) to e.g. 200, or testers on the same Wi-Fi get turned away
--      after the 30th.

-- ── Timings ─────────────────────────────────────────────────────────────────
-- One row per "report, then undo" (src/lib/usability.ts), all in milliseconds:
--   report_ms  tapped Report on the map → report saved
--   undo_ms    report saved → undo went through
--   total_ms   tapped Report → undo went through (the task time)
-- Read them in Table Editor → task_timings (or export CSV from there).
create table public.task_timings (
	id bigint generated always as identity primary key,
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	task text not null check (task in ('report_then_undo')),
	hazard_kind text,
	undo_via text check (undo_via in ('toast', 'reroute card', 'pin card')),
	report_ms integer not null check (report_ms >= 0),
	undo_ms integer not null check (undo_ms >= 0),
	total_ms integer not null check (total_ms >= 0),
	started_at timestamptz not null,
	created_at timestamptz not null default now(),
	-- did the tester have an account, or report as a guest?
	guest boolean not null default coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
);

alter table public.task_timings enable row level security;

-- The app only adds rows (its own); nobody reads them back through the app.
create policy "Record your own timings"
	on public.task_timings for insert to authenticated with check (user_id = auth.uid());

revoke all on public.task_timings from anon;
grant insert on public.task_timings to authenticated;
