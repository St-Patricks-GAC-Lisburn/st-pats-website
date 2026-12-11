-- Fixes from the shop audit: receipts escape what buyers type and show dietary needs, mixed orders
-- get both sentences, a contact address; checkout length limits and one option over several lines.
-- Run with `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email, aud, role, raw_user_meta_data, email_confirmed_at) values
  ('f5555555-5555-5555-5555-555555555555', 'pgtap.fix.admin@example.invalid', 'authenticated', 'authenticated', '{}', now());
insert into public.club_admins (user_id) values ('f5555555-5555-5555-5555-555555555555');
insert into public.shop_products (id, slug, name, kind, price_pence, asks_attendee_name, asks_dietary) values
  ('c2000000-0000-0000-0000-000000000001', 'pgtap-fix-gala', 'PgTAP Gala', 'ticket', 4500, true, true),
  ('c2000000-0000-0000-0000-000000000002', 'pgtap-fix-kit', 'PgTAP Kit', 'item', 3000, false, false);
insert into public.shop_variants (id, product_id, label, stock) values
  ('d2000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'Adult', null),
  ('d2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'Medium', 30),
  ('d2000000-0000-0000-0000-000000000003', 'c2000000-0000-0000-0000-000000000002', 'Small', 3);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select lives_ok($$ select public.place_order(
  '[{"variant_id": "d2000000-0000-0000-0000-000000000002", "quantity": 1},
    {"variant_id": "d2000000-0000-0000-0000-000000000001", "quantity": 1, "tickets": [{"attendee_name": "<a href=\"https://evil.example\">Click</a>", "dietary": "Coeliac & no nuts"}]}]',
  '{"full_name": "<b>Bold</b> O''Neill", "email": "pgtap.fix.buyer@example.invalid"}', 'collect', '4242424242424242') $$, 'a mixed order with odd text is placed');
reset role;

select ok((select html from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'pgtap.fix.buyer@example.invalid') like '%&lt;b&gt;Bold&lt;/b&gt; O&#39;Neill%', 'the buyer''s name is escaped in the receipt');
select ok((select html from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'pgtap.fix.buyer@example.invalid') not like '%href="https://evil%', '... and a ticket name cannot add a link');
select ok((select html from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'pgtap.fix.buyer@example.invalid') like '%Dietary: Coeliac &amp; no nuts%', 'dietary needs are in the receipt');
select ok((select html from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'pgtap.fix.buyer@example.invalid') like '%Collect your kit%this email is your ticket%', 'kit and tickets together: both sentences');
select ok((select html from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'pgtap.fix.buyer@example.invalid') like '%mailto:communications.lisburnstpatricks.antrim@gaa.ie%', 'the receipt gives the club''s address');
select ok((select html from public.shop_receipts r join public.shop_orders o on o.id = r.order_id where o.email = 'pgtap.fix.buyer@example.invalid') not like '%– –%', 'no stray dashes for details a line does not have');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$ select public.place_order('[{"variant_id": "d2000000-0000-0000-0000-000000000002", "quantity": 1}]',
  jsonb_build_object('full_name', repeat('x', 121), 'email', 'pgtap.long@example.invalid'), 'collect', '4242424242424242') $$,
  'P0001', 'Your name, email or mobile is too long.', 'a very long name is refused');
select throws_ok($$ select public.place_order(
  jsonb_build_array(jsonb_build_object('variant_id', 'd2000000-0000-0000-0000-000000000001', 'quantity', 1, 'tickets', jsonb_build_array(jsonb_build_object('attendee_name', 'Ann', 'dietary', repeat('x', 301))))),
  '{"full_name": "Long Diet", "email": "pgtap.long@example.invalid"}', 'collect', '4242424242424242') $$,
  'P0001', 'A ticket name, child''s name or dietary note is too long.', 'a very long dietary note is refused');
select throws_ok($$ select public.place_order(
  '[{"variant_id": "d2000000-0000-0000-0000-000000000002", "quantity": 20}, {"variant_id": "d2000000-0000-0000-0000-000000000002", "quantity": 5}]',
  '{"full_name": "Split Lines", "email": "pgtap.split@example.invalid"}', 'collect', '4242424242424242') $$,
  'P0001', 'Choose between 1 and 20 of each item.', 'one option over several lines counts together (20 at most)');
select throws_ok($$ select public.place_order(
  '[{"variant_id": "d2000000-0000-0000-0000-000000000003", "quantity": 2}, {"variant_id": "d2000000-0000-0000-0000-000000000003", "quantity": 2}]',
  '{"full_name": "Split Stock", "email": "pgtap.split@example.invalid"}', 'collect', '4242424242424242') $$,
  'P0001', 'Only 3 left: PgTAP Kit (Small)', '... and never more than are left, with a clear message');
reset role;
select is((select stock from public.shop_variants where id = 'd2000000-0000-0000-0000-000000000003'), 3, 'refused orders take no stock');

-- Resend is refused once an order is refunded (the email says "Total paid").
set local role authenticated;
set local request.jwt.claims = '{"sub": "f5555555-5555-5555-5555-555555555555", "role": "authenticated"}';
select lives_ok($$ select public.admin_refund_order((select id from public.shop_orders where email = 'pgtap.fix.buyer@example.invalid')) $$, 'an admin refunds the order');
select throws_ok($$ select public.admin_resend_receipt((select id from public.shop_orders where email = 'pgtap.fix.buyer@example.invalid')) $$,
  'P0001', 'That order was refunded, so there is no receipt to resend.', 'resend is refused for a refunded order');
reset role;

select * from finish();
rollback;
