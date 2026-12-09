-- Usability study: number participants 1, 2, 3, … in the order they open the study
-- link (/map?study), so they can enter the same number in the form and it matches
-- task_timings.participant_id. Run once after 20_participant_ids.sql.
--
-- Before the real study, start the count again from 1 (deletes nothing):
--   alter sequence public.participant_number restart with 1;
create sequence public.participant_number;

-- Anyone with the study link may take the next number, logged in or not.
create function public.next_participant()
returns bigint
language sql
security definer
set search_path = ''
as $$
	select nextval('public.participant_number');
$$;

revoke all on function public.next_participant() from public;
grant execute on function public.next_participant() to anon, authenticated;
