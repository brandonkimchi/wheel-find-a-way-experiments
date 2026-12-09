-- Usability study: each task timing says which participant it came from (the ID
-- from the study link, /map?study=P07, or one made up for them, e.g. P-4k2x).
-- Run once after 19_guest_reports.sql: SQL Editor → New query → paste → Run.
--
-- To see results: Table Editor → task_timings (or export CSV from there).
alter table public.task_timings add column participant_id text;

create index task_timings_participant_id on public.task_timings (participant_id);
