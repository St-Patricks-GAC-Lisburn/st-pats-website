-- The club shop (docs/plans/club-shop.md): products, place_order, who sees which orders, admin
-- actions, receipts. Run with `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

-- People: an admin, a member, another member.
insert into auth.users (id, email, aud, role, raw_user_meta_data, email_confirmed_at) values
  ('b4444444-4444-4444-4444-444444444444', 'pgtap.shop.admin@example.invalid', 'authenticated', 'authenticated', '{}', now()),
  ('b1111111-1111-1111-1111-111111111111', 'pgtap.shop.member@example.invalid', 'authenticated', 'authenticated', '{}', now()),
  ('b2222222-2222-2222-2222-222222222222', 'pgtap.shop.other@example.invalid', 'authenticated', 'authenticated', '{}', now());
insert into public.club_admins (user_id) values ('b4444444-4444-4444-4444-444444444444');

-- Products (as the database owner, like a seed).
insert into public.shop_products (id, slug, name, category, kind, price_pence, active, sales_close_at, asks_attendee_name, asks_dietary, asks_child) values
  ('c0000000-0000-0000-0000-000000000001', 'pgtap-jersey', 'PgTAP Jersey', 'kit', 'item', 3420, true, null, false, false, false),
  ('c0000000-0000-0000-0000-000000000002', 'pgtap-gala', 'PgTAP Gala Dinner', 'events', 'ticket', 4500, true, now() + interval '30 days', true, true, false),
  ('c0000000-0000-0000-0000-000000000003', 'pgtap-camp', 'PgTAP Easter Camp', 'camps', 'ticket', 2500, true, now() + interval '30 days', false, false, true),
  ('c0000000-0000-0000-0000-000000000004', 'pgtap-hidden', 'PgTAP Old Hoodie', 'kit', 'item', 2000, false, null, false, false, false),
  ('c0000000-0000-0000-0000-000000000005', 'pgtap-closed', 'PgTAP Xmas Social', 'events', 'ticket', 1500, true, now() - interval '1 day', false, false, false);
insert into public.shop_variants (id, product_id, label, stock, sort) values
  ('d0000000-0000-0000-0000-000000000011', 'c0000000-0000-0000-0000-000000000001', 'Medium', 2, 1),
  ('d0000000-0000-0000-0000-000000000012', 'c0000000-0000-0000-0000-000000000001', 'Large', 0, 2),
  ('d0000000-0000-0000-0000-000000000021', 'c0000000-0000-0000-0000-000000000002', 'Adult ticket', 3, 1),
  ('d0000000-0000-0000-0000-000000000031', 'c0000000-0000-0000-0000-000000000003', 'Camp place', 5, 1),
  ('d0000000-0000-0000-0000-000000000041', 'c0000000-0000-0000-0000-000000000004', 'One size', 9, 1),
  ('d0000000-0000-0000-0000-000000000051', 'c0000000-0000-0000-0000-000000000005', 'Ticket', 9, 1);

-- 1. Products: on sale for everyone, changed only by admins ----------------------------------
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is((select count(*)::int from public.shop_products where slug like 'pgtap-%'), 4, 'shoppers see products on sale, not hidden ones');
select is((select count(*)::int from public.shop_variants v join public.shop_products p on p.id = v.product_id where p.slug = 'pgtap-hidden'), 0, '... nor a hidden product''s sizes');
select throws_ok($$ insert into public.shop_products (slug, name, category, kind, price_pence) values ('x', 'X', 'kit', 'item', 1) $$, '42501', null, 'shoppers cannot add products');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "b1111111-1111-1111-1111-111111111111", "role": "authenticated", "email": "pgtap.shop.member@example.invalid"}';
update public.shop_products set price_pence = 1 where slug = 'pgtap-jersey';
update public.shop_variants set stock = 999 where id = 'd0000000-0000-0000-0000-000000000011';
reset role;
select is((select price_pence from public.shop_products where slug = 'pgtap-jersey'), 3420, 'a member cannot change a price');
select is((select stock from public.shop_variants where id = 'd0000000-0000-0000-0000-000000000011'), 2, '... or stock');

set local role authenticated;
set local request.jwt.claims = '{"sub": "b4444444-4444-4444-4444-444444444444", "role": "authenticated", "email": "pgtap.shop.admin@example.invalid"}';
update public.shop_products set price_pence = 3500 where slug = 'pgtap-jersey';
select is((select price_pence from public.shop_products where slug = 'pgtap-jersey'), 3500, 'an admin can change a price');
select is((select count(*)::int from public.shop_products where slug like 'pgtap-%'), 5, 'an admin sees hidden products too');
update public.shop_products set price_pence = 3420 where slug = 'pgtap-jersey';
reset role;

-- 2. A guest buys: prices and stock from the database ----------------------------------------
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select lives_ok($$
  select public.place_order(
    '[{"variant_id": "d0000000-0000-0000-0000-000000000011", "quantity": 1, "price_pence": 1}]',
    '{"full_name": "Guest Buyer", "email": " PgTap.Shop.Member@Example.Invalid ", "phone": ""}',
    'post', '4242 4242 4242 4242')
$$, 'a guest can buy (no account needed)');
reset role;
select is((select total_pence from public.shop_orders where email = 'pgtap.shop.member@example.invalid' order by created_at limit 1), 3420 + 350, 'the total comes from the database (a price sent from the browser is ignored), plus postage');
select is((select stock from public.shop_variants where id = 'd0000000-0000-0000-0000-000000000011'), 1, 'stock goes down');
select is((select user_id from public.shop_orders where email = 'pgtap.shop.member@example.invalid' order by created_at limit 1), null, 'a guest order has no account');
select is((select phone from public.shop_orders where email = 'pgtap.shop.member@example.invalid' order by created_at limit 1), null, 'mobile is optional');
select is((select status from public.shop_orders where email = 'pgtap.shop.member@example.invalid' order by created_at limit 1), 'paid', 'the order is paid');

-- 3. What can't be bought --------------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000012", "quantity": 1}]', '{"full_name": "G", "email": "g@example.com"}', 'collect', '4242424242424242') $$,
  'P0001', 'Sold out: PgTAP Jersey (Large)', 'sold out');
select throws_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000011", "quantity": 2}]', '{"full_name": "G", "email": "g@example.com"}', 'collect', '4242424242424242') $$,
  'P0001', 'Only 1 left: PgTAP Jersey (Medium)', 'not more than is left');
select throws_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000051", "quantity": 1}]', '{"full_name": "G", "email": "g@example.com"}', 'collect', '4242424242424242') $$,
  'P0001', 'Sales have closed: PgTAP Xmas Social', 'sales closed');
select throws_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000041", "quantity": 1}]', '{"full_name": "G", "email": "g@example.com"}', 'collect', '4242424242424242') $$,
  'P0001', 'Not on sale: PgTAP Old Hoodie', 'hidden products');
select throws_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000011", "quantity": 1}]', '{"full_name": "G", "email": ""}', 'collect', '4242424242424242') $$,
  'P0001', 'Enter an email address for your receipt.', 'an email is required');
select throws_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000011", "quantity": 1}]', '{"full_name": "", "email": "g@example.com"}', 'collect', '4242424242424242') $$,
  'P0001', 'Enter your name.', 'a name is required');
select throws_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000011", "quantity": 1}]', '{"full_name": "G", "email": "g@example.com"}', 'collect', '4000 0000 0000 0002') $$,
  'P0001', 'Your card was declined.', 'a declined card');
select throws_ok($$ select public.place_order('[]', '{"full_name": "G", "email": "g@example.com"}', 'collect', '4242424242424242') $$,
  'P0001', 'Your basket is empty.', 'an empty basket');
reset role;
select is((select stock from public.shop_variants where id = 'd0000000-0000-0000-0000-000000000011'), 1, 'failed orders take no stock');
select is((select count(*)::int from public.shop_orders where email = 'g@example.com'), 0, '... and make no order');

-- 4. Tickets: details per ticket ----------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000021", "quantity": 2, "tickets": [{"attendee_name": "Ann"}]}]', '{"full_name": "G", "email": "gala@example.com"}', 'collect', '4242424242424242') $$,
  'P0001', 'Enter a name for each ticket: PgTAP Gala Dinner.', 'a name for each gala ticket');
select throws_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000031", "quantity": 1, "tickets": [{"child_name": "Óisín"}]}]', '{"full_name": "G", "email": "camp@example.com"}', 'collect', '4242424242424242') $$,
  'P0001', 'Enter the child''s name and age group for each place: PgTAP Easter Camp.', 'child details for camps');
select lives_ok($$ select public.place_order(
  '[{"variant_id": "d0000000-0000-0000-0000-000000000021", "quantity": 2, "tickets": [{"attendee_name": "Ann", "dietary": "Vegetarian"}, {"attendee_name": "Bob"}]},
    {"variant_id": "d0000000-0000-0000-0000-000000000031", "quantity": 1, "tickets": [{"child_name": "Óisín", "child_age_group": "U10"}]}]',
  '{"full_name": "Gala Guest", "email": "gala@example.com", "phone": "07700 900123"}', 'post', '4242424242424242') $$, 'tickets with their details');
reset role;
select is((select count(*)::int from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'gala@example.com'), 3, 'one line per ticket');
select is((select dietary from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'gala@example.com' and attendee_name = 'Ann'), 'Vegetarian', 'dietary needs are kept');
select is((select total_pence from public.shop_orders where email = 'gala@example.com'), 4500 * 2 + 2500, 'no postage on tickets');
select is((select stock from public.shop_variants where id = 'd0000000-0000-0000-0000-000000000021'), 1, 'places go down');

-- 5. Receipts ------------------------------------------------------------------------------------
select is((select count(*)::int from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'gala@example.com'), 1, 'a receipt is queued for each order');
select matches((select r.html from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'gala@example.com'), 'PgTAP Gala Dinner', '... listing what was bought');

-- 6. Who sees which orders --------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "b1111111-1111-1111-1111-111111111111", "role": "authenticated", "email": "pgtap.shop.member@example.invalid"}';
select lives_ok($$ select public.place_order('[{"variant_id": "d0000000-0000-0000-0000-000000000031", "quantity": 1, "tickets": [{"child_name": "Aoibhe", "child_age_group": "U8"}]}]', '{"full_name": "Shop Member", "email": "pgtap.shop.member@example.invalid"}', 'collect', '4242424242424242') $$, 'a member buys');
select is((select count(*)::int from public.shop_orders where user_id = auth.uid()), 1, '... and the order is on their account');
select is((select count(*)::int from public.shop_orders), 2, 'a member sees their own orders and earlier guest orders with their email');
select is((select count(*)::int from public.shop_order_items), 2, '... and their items');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "b2222222-2222-2222-2222-222222222222", "role": "authenticated", "email": "pgtap.shop.other@example.invalid"}';
select is((select count(*)::int from public.shop_orders), 0, 'another member sees none of them');
select throws_ok($$ select public.admin_refund_order((select id from public.shop_orders limit 1)) $$, '42501', null, 'a member cannot refund');
reset role;

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is((select count(*)::int from public.shop_orders), 0, 'signed out: no orders visible');
reset role;

-- 7. Admin: all orders, refunds put stock back --------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "b4444444-4444-4444-4444-444444444444", "role": "authenticated", "email": "pgtap.shop.admin@example.invalid"}';
select is((select count(*)::int from public.shop_orders where email in ('gala@example.com', 'pgtap.shop.member@example.invalid')), 3, 'an admin sees every order');
select lives_ok($$ select public.admin_refund_order((select id from public.shop_orders where email = 'gala@example.com')) $$, 'an admin refunds');
select is((select status from public.shop_orders where email = 'gala@example.com'), 'refunded', '... the order is refunded');
reset role;
select is((select stock from public.shop_variants where id = 'd0000000-0000-0000-0000-000000000021'), 3, '... and the places go back');

select * from finish();
rollback;
