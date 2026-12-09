-- WheelFindAWay database schema.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.

-- One profile per account, created automatically on sign-up.
create table public.profiles (
	id uuid primary key references auth.users (id) on delete cascade,
	username text not null check (username ~ '^[A-Za-z0-9_.]{3,20}$'),
	total_km numeric not null default 0,
	created_at timestamptz not null default now()
);

-- Usernames are unique regardless of case ("Marcus" and "marcus" clash).
create unique index profiles_username_key on public.profiles (lower(username));

-- Row-level security: signed-in users can see profiles (for friends and the feed),
-- but only change their own.
alter table public.profiles enable row level security;

create policy "Profiles are visible to signed-in users"
	on public.profiles for select to authenticated using (true);

create policy "Users can update their own profile"
	on public.profiles for update to authenticated
	using (auth.uid() = id) with check (auth.uid() = id);

-- Create the profile from the username given at sign-up.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
	insert into public.profiles (id, username)
	values (new.id, new.raw_user_meta_data ->> 'username');
	return new;
end;
$$;

create trigger on_auth_user_created
	after insert on auth.users
	for each row execute function public.handle_new_user();

-- Accounts created before this file was run have no profile yet: add them.
insert into public.profiles (id, username)
select
	id,
	coalesce(
		nullif(raw_user_meta_data ->> 'username', ''),
		'user_' || left(replace(id::text, '-', ''), 8)
	)
from auth.users
on conflict (id) do nothing;
