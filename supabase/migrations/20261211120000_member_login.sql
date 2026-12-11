-- Member login (docs/plans/member-login.md): a profile per login, club admins, and the rules.
-- Members see and change only their own profile; nobody can make themselves an admin.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Given on first sign-in; null until then.
  full_name text check (full_name is null or char_length(btrim(full_name)) between 1 and 80),
  -- Accounts are for adults (parents hold accounts for children).
  adult_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'One row per website login: the member''s name and 18+ confirmation.';

create table public.club_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

comment on table public.club_admins is 'Club admins. Added by hand in the Supabase dashboard; never writable from the website.';

-- Row-level security: every table starts closed.
alter table public.profiles enable row level security;
alter table public.club_admins enable row level security;

-- Only what the website needs: read your own profile, change your name and 18+ confirmation.
revoke all on public.profiles from anon, authenticated;
revoke all on public.club_admins from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (full_name, adult_confirmed_at) on public.profiles to authenticated;
grant select on public.club_admins to authenticated;

create policy "Members read their own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "Members update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Admins see their own admin entry"
  on public.club_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- A profile for every new login.
create function public.create_profile_for_new_login()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger create_profile_after_signup
  after insert on auth.users
  for each row execute function public.create_profile_for_new_login();

-- Keep updated_at current.
create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Is the signed-in member a club admin?
create function public.is_club_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.club_admins where user_id = (select auth.uid()));
$$;

revoke execute on function public.is_club_admin() from public, anon;
grant execute on function public.is_club_admin() to authenticated;

-- "Delete my account": removes the login; the profile goes with it.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from auth.users where id = (select auth.uid());
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Trigger functions are never called from the website.
revoke execute on function public.create_profile_for_new_login() from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
