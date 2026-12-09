-- Notifications (the bell): new followers and new reviews of your routes.
-- They're read straight from `follows` and `reviews`; this only stores when you
-- last opened the bell, so the unread count is the same on every device.
-- Run once after 10_launch_fixes.sql: SQL Editor → New query → paste → Run.

alter table public.profiles
	add column notifications_seen_at timestamptz not null default now();

-- 10_launch_fixes.sql limits which profile columns you can edit; add this one.
grant update (notifications_seen_at) on public.profiles to authenticated;
