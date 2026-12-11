-- Shop categories named by admins (like GoDaddy's), a product in any number of them; and
-- confirmation emails visible to admins, with a resend (docs/plans/club-shop.md).

create table public.shop_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.shop_product_categories (
  product_id uuid not null references public.shop_products (id) on delete cascade,
  category_id uuid not null references public.shop_categories (id) on delete cascade,
  primary key (product_id, category_id)
);

create index shop_product_categories_category on public.shop_product_categories (category_id);

-- The four fixed categories become the first named ones; products keep theirs.
insert into public.shop_categories (name, slug, sort) values
  ('Club kit', 'kit', 4), ('Events', 'events', 1), ('Camps', 'camps', 2), ('Fundraisers', 'fundraisers', 3);
insert into public.shop_product_categories (product_id, category_id)
  select p.id, c.id from public.shop_products p join public.shop_categories c on c.slug = p.category;
alter table public.shop_products drop column category;

alter table public.shop_categories enable row level security;
alter table public.shop_product_categories enable row level security;
revoke all on public.shop_categories, public.shop_product_categories from anon, authenticated;
grant select on public.shop_categories, public.shop_product_categories to anon, authenticated;
grant insert, update, delete on public.shop_categories, public.shop_product_categories to authenticated;

create policy "Categories for everyone" on public.shop_categories for select using (true);
create policy "Admins add categories" on public.shop_categories for insert to authenticated with check (public.is_club_admin());
create policy "Admins rename categories" on public.shop_categories for update to authenticated using (public.is_club_admin()) with check (public.is_club_admin());
create policy "Admins remove categories" on public.shop_categories for delete to authenticated using (public.is_club_admin());

create policy "Product categories for everyone" on public.shop_product_categories for select using (true);
create policy "Admins file products" on public.shop_product_categories for insert to authenticated with check (public.is_club_admin());
create policy "Admins unfile products" on public.shop_product_categories for delete to authenticated using (public.is_club_admin());

-- Confirmation emails: admins can see when each was sent.
grant select (id, order_id, to_email, subject, created_at) on public.shop_receipts to authenticated;
create policy "Admins see confirmation emails" on public.shop_receipts for select to authenticated using (public.is_club_admin());

-- Resend an order's confirmation email (the newest copy goes out again).
create function public.admin_resend_receipt(order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_club_admin() then
    raise exception 'Only club admins can resend emails' using errcode = '42501';
  end if;
  insert into public.shop_receipts (order_id, to_email, subject, html)
  select r.order_id, r.to_email, r.subject, r.html
  from public.shop_receipts r
  where r.order_id = admin_resend_receipt.order_id
  order by r.created_at desc
  limit 1;
  if not found then
    raise exception 'No email to resend for that order.';
  end if;
end;
$$;

revoke execute on function public.admin_resend_receipt(uuid) from public, anon;
grant execute on function public.admin_resend_receipt(uuid) to authenticated;
