-- Shop categories (named by admins, a product in several) and confirmation emails for admins.
-- Run with `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email, aud, role, raw_user_meta_data, email_confirmed_at) values
  ('f4444444-4444-4444-4444-444444444444', 'pgtap.cat.admin@example.invalid', 'authenticated', 'authenticated', '{}', now()),
  ('f1111111-1111-1111-1111-111111111111', 'pgtap.cat.member@example.invalid', 'authenticated', 'authenticated', '{}', now());
insert into public.club_admins (user_id) values ('f4444444-4444-4444-4444-444444444444');
insert into public.shop_products (id, slug, name, kind, price_pence) values
  ('c1000000-0000-0000-0000-000000000001', 'pgtap-lms', 'PgTAP LMS', 'ticket', 1000);
insert into public.shop_variants (id, product_id, label, stock) values
  ('d1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Entry', null);

-- Admins name categories and put products in them
set local role authenticated;
set local request.jwt.claims = '{"sub": "f4444444-4444-4444-4444-444444444444", "role": "authenticated"}';
select lives_ok($$ insert into public.shop_categories (id, name, slug) values
  ('a1000000-0000-0000-0000-000000000001', 'PgTAP Fundraisers', 'pgtap-fundraisers'),
  ('a1000000-0000-0000-0000-000000000002', 'PgTAP LMS', 'pgtap-lms-cat') $$, 'an admin adds categories');
select lives_ok($$ insert into public.shop_product_categories (product_id, category_id) values
  ('c1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001'),
  ('c1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002') $$, 'a product can be in several categories');
select throws_ok($$ insert into public.shop_categories (name, slug) values ('PgTAP Fundraisers', 'other-slug') $$, '23505', null, 'category names are unique');
reset role;

-- Everyone sees categories; members can't change them
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is((select count(*)::int from public.shop_categories where slug like 'pgtap-%'), 2, 'shoppers see categories');
select is((select count(*)::int from public.shop_product_categories where product_id = 'c1000000-0000-0000-0000-000000000001'), 2, '... and which products are in them');
select throws_ok($$ insert into public.shop_categories (name, slug) values ('X', 'x') $$, '42501', null, 'shoppers cannot add categories');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "f1111111-1111-1111-1111-111111111111", "role": "authenticated"}';
delete from public.shop_categories where slug like 'pgtap-%';
reset role;
select is((select count(*)::int from public.shop_categories where slug like 'pgtap-%'), 2, 'a member cannot remove categories');

-- Removing a category keeps its products
set local role authenticated;
set local request.jwt.claims = '{"sub": "f4444444-4444-4444-4444-444444444444", "role": "authenticated"}';
delete from public.shop_categories where slug = 'pgtap-lms-cat';
reset role;
select is((select count(*)::int from public.shop_products where slug = 'pgtap-lms'), 1, 'removing a category keeps the product');
select is((select count(*)::int from public.shop_product_categories where product_id = 'c1000000-0000-0000-0000-000000000001'), 1, '... in its other category');

-- Confirmation emails: admins see when they were sent, and can resend
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select public.place_order('[{"variant_id": "d1000000-0000-0000-0000-000000000001", "quantity": 1}]', '{"full_name": "Entrant", "email": "pgtap.entrant@example.invalid"}', 'collect', '4242424242424242');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "f1111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select throws_ok($$ select public.admin_resend_receipt((select id from public.shop_orders where email = 'pgtap.entrant@example.invalid')) $$, '42501', null, 'a member cannot resend emails');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "f4444444-4444-4444-4444-444444444444", "role": "authenticated"}';
select is((select count(*)::int from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'pgtap.entrant@example.invalid'), 1, 'an admin sees the confirmation email was sent');
select lives_ok($$ select public.admin_resend_receipt((select id from public.shop_orders where email = 'pgtap.entrant@example.invalid')) $$, 'an admin resends it');
select is((select count(*)::int from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'pgtap.entrant@example.invalid'), 2, '... and it is sent again');
reset role;

select * from finish();
rollback;
