-- Usability study, old UI (v1): a report can also be removed under
-- Profile → Reported hazards, and each timing records which UI the participant had.
-- Run once after 21_participant_numbers.sql, BEFORE deploying the v1 study build.
--
--   ui_version  1 = old UI (Undo for 5 s, else Profile → Reported hazards)
--               2 = new UI (Undo for 8 s, else pin → Remove my report)
-- Rows saved before this file have ui_version null: they are all the new UI (2).
alter table public.task_timings add column ui_version smallint check (ui_version in (1, 2));

alter table public.task_timings drop constraint task_timings_undo_via_check;
alter table public.task_timings
	add constraint task_timings_undo_via_check
	check (undo_via in ('toast', 'reroute card', 'pin card', 'profile page'));
