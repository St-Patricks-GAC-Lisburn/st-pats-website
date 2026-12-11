-- Member login: the club newsletter choice on each account (docs/plans/member-login.md).
-- One setting per account, so a member can never be on the list twice. The PRO exports the list
-- (newsletter_subscribers) and uploads it to GoDaddy Email Marketing, which sends the emails.

alter table public.profiles
  add column newsletter_opt_in boolean not null default false,
  -- When the member last turned it on or off (set by the database, not the member).
  add column newsletter_changed_at timestamptz;

grant update (newsletter_opt_in) on public.profiles to authenticated;

create function public.record_newsletter_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.newsletter_opt_in is distinct from old.newsletter_opt_in then
    new.newsletter_changed_at = now();
  end if;
  return new;
end;
$$;

create trigger profiles_record_newsletter_change
  before update on public.profiles
  for each row execute function public.record_newsletter_change();

revoke execute on function public.record_newsletter_change() from public, anon, authenticated;

-- The subscriber list, for club admins only (Supabase dashboard or a later admin page).
create function public.newsletter_subscribers()
returns table (email text, full_name text, subscribed_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_club_admin() then
    raise exception 'Only club admins can see the newsletter list' using errcode = '42501';
  end if;
  return query
    select u.email::text, p.full_name, p.newsletter_changed_at
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.newsletter_opt_in
    order by p.newsletter_changed_at;
end;
$$;

revoke execute on function public.newsletter_subscribers() from public, anon;
grant execute on function public.newsletter_subscribers() to authenticated;
