-- Shop admins and product pictures (docs/plans/club-shop.md): admins make other accounts admins
-- from the admin screens, and upload product pictures.

-- Admin list, for admins.
create function public.admin_list_admins()
returns table (user_id uuid, email text, full_name text, added_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_club_admin() then
    raise exception 'Only club admins can see the admin list' using errcode = '42501';
  end if;
  return query
    select a.user_id, u.email::text, p.full_name, a.added_at
    from public.club_admins a
    join auth.users u on u.id = a.user_id
    left join public.profiles p on p.id = a.user_id
    order by a.added_at;
end;
$$;

-- Make an existing account an admin, by email.
create function public.admin_add_admin(email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_club_admin() then
    raise exception 'Only club admins can add admins' using errcode = '42501';
  end if;
  select id into v_id from auth.users u where lower(u.email) = lower(btrim(admin_add_admin.email));
  if v_id is null then
    raise exception 'No account with that email. Ask them to sign up on the website first.';
  end if;
  insert into public.club_admins (user_id) values (v_id) on conflict do nothing;
end;
$$;

create function public.admin_remove_admin(user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_club_admin() then
    raise exception 'Only club admins can remove admins' using errcode = '42501';
  end if;
  if (select count(*) from public.club_admins) <= 1 and exists (select 1 from public.club_admins a where a.user_id = admin_remove_admin.user_id) then
    raise exception 'There must always be at least one admin.';
  end if;
  delete from public.club_admins a where a.user_id = admin_remove_admin.user_id;
end;
$$;

revoke execute on function public.admin_list_admins() from public, anon;
revoke execute on function public.admin_add_admin(text) from public, anon;
revoke execute on function public.admin_remove_admin(uuid) from public, anon;
grant execute on function public.admin_list_admins() to authenticated;
grant execute on function public.admin_add_admin(text) to authenticated;
grant execute on function public.admin_remove_admin(uuid) to authenticated;

-- Product pictures: a public bucket; only admins upload, change or remove.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-images', 'shop-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "Admins upload shop pictures" on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-images' and public.is_club_admin());
create policy "Admins change shop pictures" on storage.objects for update to authenticated
  using (bucket_id = 'shop-images' and public.is_club_admin());
create policy "Admins remove shop pictures" on storage.objects for delete to authenticated
  using (bucket_id = 'shop-images' and public.is_club_admin());
