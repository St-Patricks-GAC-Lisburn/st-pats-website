-- Refunds: whole order or part (single tickets, some of a kit line), amounts from the database,
-- postage only when nothing is left, stock back, refund emails, plain-text copies of every email.
-- docs/plans/club-shop.md "Refunds". Run with `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

insert into auth.users (id, email, aud, role, raw_user_meta_data, email_confirmed_at) values
  ('f6666666-6666-6666-6666-666666666666', 'pgtap.refund.admin@example.invalid', 'authenticated', 'authenticated', '{}', now()),
  ('f7777777-7777-7777-7777-777777777777', 'pgtap.refund.member@example.invalid', 'authenticated', 'authenticated', '{}', now());
insert into public.club_admins (user_id) values ('f6666666-6666-6666-6666-666666666666');
insert into public.shop_products (id, slug, name, kind, price_pence, asks_attendee_name, asks_dietary) values
  ('c3000000-0000-0000-0000-000000000001', 'pgtap-rf-gala', 'PgTAP Gala', 'ticket', 4500, true, true),
  ('c3000000-0000-0000-0000-000000000002', 'pgtap-rf-kit', 'PgTAP Jersey', 'item', 3000, false, false);
insert into public.shop_variants (id, product_id, label, stock) values
  ('d3000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000001', 'Adult', 10),
  ('d3000000-0000-0000-0000-000000000002', 'c3000000-0000-0000-0000-000000000002', 'Medium', 10),
  ('d3000000-0000-0000-0000-000000000003', 'c3000000-0000-0000-0000-000000000002', 'Small', null);

-- Order A: 3 gala tickets + 2 Medium jerseys, posted (postage 350): 3 × 4500 + 2 × 3000 + 350 = 19 850.
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select public.place_order(
  '[{"variant_id": "d3000000-0000-0000-0000-000000000001", "quantity": 3, "tickets": [{"attendee_name": "Ann"}, {"attendee_name": "Bob", "dietary": "Vegan"}, {"attendee_name": "Cat"}]},
    {"variant_id": "d3000000-0000-0000-0000-000000000002", "quantity": 2}]',
  '{"full_name": "Refund Buyer", "email": "pgtap.refund.a@example.invalid"}', 'post', '4242424242424242');
-- Order B: one ticket. Order C: 1 Small jersey (no stock limit).
select public.place_order('[{"variant_id": "d3000000-0000-0000-0000-000000000001", "quantity": 1, "tickets": [{"attendee_name": "Dan"}]}]',
  '{"full_name": "Single Buyer", "email": "pgtap.refund.b@example.invalid"}', 'collect', '4242424242424242');
select public.place_order('[{"variant_id": "d3000000-0000-0000-0000-000000000003", "quantity": 1}]',
  '{"full_name": "Small Buyer", "email": "pgtap.refund.c@example.invalid"}', 'collect', '4242424242424242');
reset role;

create temp table ids as
select
  (select id from public.shop_orders where email = 'pgtap.refund.a@example.invalid') as a,
  (select id from public.shop_orders where email = 'pgtap.refund.b@example.invalid') as b,
  (select id from public.shop_orders where email = 'pgtap.refund.c@example.invalid') as c,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.refund.a@example.invalid' and i.attendee_name = 'Bob') as bob,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.refund.a@example.invalid' and i.attendee_name = 'Ann') as ann,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.refund.a@example.invalid' and i.attendee_name = 'Cat') as cat,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.refund.a@example.invalid' and i.kind = 'item') as kit,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.refund.b@example.invalid') as dan;
grant select on ids to authenticated, anon;

-- 1. Set-up and plain-text receipts -----------------------------------------------------------------
select is((select total_pence from public.shop_orders where id = (select a from ids)), 19850, 'order A costs 19 850');
select is((select refunded_pence from public.shop_orders where id = (select a from ids)), 0, 'nothing refunded yet');
select is((select count(*)::int from public.shop_order_items where order_id = (select a from ids) and refunded_quantity = 0), 4, 'every line starts with none refunded');
select ok((select text_body from public.shop_receipts where order_id = (select a from ids) and kind = 'receipt') like '%Order SP-%', 'the receipt has a plain-text copy');
select ok((select text_body from public.shop_receipts where order_id = (select a from ids) and kind = 'receipt') like '%Total paid: £198.50%', '... with the total');
select ok((select text_body from public.shop_receipts where order_id = (select a from ids) and kind = 'receipt') like '%Bob%Dietary: Vegan%', '... ticket names and dietary needs');
select ok((select text_body from public.shop_receipts where order_id = (select a from ids) and kind = 'receipt') not like '%<%', '... and no HTML in it');
select ok((select html from public.shop_receipts where order_id = (select a from ids) and kind = 'receipt') like '%<table%', 'the formatted copy is still there');

-- 2. Who can refund ------------------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select bob from ids), 'quantity', 1))) $$, '42501', null, 'a shopper cannot refund');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "f7777777-7777-7777-7777-777777777777", "role": "authenticated"}';
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select bob from ids), 'quantity', 1))) $$, '42501', 'Only club admins can refund orders', 'a member cannot refund');
select throws_ok($$ select public.admin_refund_order((select a from ids)) $$, '42501', 'Only club admins can refund orders', '... nor refund a whole order');
select throws_ok($$ select public.shop_refund((select a from ids), null) $$, '42501', null, 'nobody calls the inside refund function directly');
reset role;

-- 3. Bad requests are refused with plain messages, and change nothing ----------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "f6666666-6666-6666-6666-666666666666", "role": "authenticated"}';
select throws_ok($$ select public.admin_refund_items((select a from ids), '[]') $$, 'P0001', 'Choose what to refund.', 'an empty refund is refused');
select throws_ok($$ select public.admin_refund_items((select a from ids), null) $$, 'P0001', 'Choose what to refund.', '... and a missing one');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select bob from ids), 'quantity', 0))) $$, 'P0001', 'Choose how many to refund (1 or more of each).', 'quantity 0 is refused');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select bob from ids), 'quantity', -1))) $$, 'P0001', 'Choose how many to refund (1 or more of each).', 'a negative quantity is refused');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select kit from ids), 'quantity', 1.5))) $$, 'P0001', 'Choose how many to refund (1 or more of each).', 'part of a jersey is refused');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select kit from ids), 'quantity', 'two'))) $$, 'P0001', 'Choose how many to refund (1 or more of each).', 'a quantity in words is refused');
select throws_ok($$ select public.admin_refund_items((select a from ids), '[{"item_id": "not-an-id", "quantity": 1}]') $$, 'P0001', 'That item is not in this order.', 'a made-up item is refused');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select dan from ids), 'quantity', 1))) $$, 'P0001', 'That item is not in this order.', 'an item from another order is refused');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select kit from ids), 'quantity', 3))) $$, 'P0001', 'Only 2 left to refund: PgTAP Jersey (Medium)', 'more than were bought is refused');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select kit from ids), 'quantity', 2), jsonb_build_object('item_id', (select kit from ids), 'quantity', 1))) $$, 'P0001', 'Only 2 left to refund: PgTAP Jersey (Medium)', 'the same line twice in one request counts together');
select throws_ok($$ select public.admin_refund_items('00000000-0000-0000-0000-000000000000', jsonb_build_array(jsonb_build_object('item_id', (select bob from ids), 'quantity', 1))) $$, 'P0001', 'That order was not found.', 'an unknown order is refused');
reset role;
select is((select refunded_pence from public.shop_orders where id = (select a from ids)), 0, 'refused requests refund nothing');
select is((select count(*)::int from public.shop_refunds where order_id = (select a from ids)), 0, '... and record nothing');

-- 4. Refund one ticket of three ------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "f6666666-6666-6666-6666-666666666666", "role": "authenticated"}';
select is(public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select bob from ids), 'quantity', 1))) - 'refund_id',
  '{"amount_pence": 4500, "postage_pence": 0, "fully_refunded": false}'::jsonb, 'one ticket: £45, no postage, order not finished');
reset role;
select is((select refunded_pence from public.shop_orders where id = (select a from ids)), 4500, 'the order shows £45 refunded');
select is((select status from public.shop_orders where id = (select a from ids)), 'paid', '... and keeps its status');
select is((select refunded_quantity from public.shop_order_items where id = (select bob from ids)), 1, 'Bob''s ticket is refunded');
select is((select stock from public.shop_variants where id = 'd3000000-0000-0000-0000-000000000001'), 7, 'his place is back (10 − 3 − 1 + 1)');
select is((select created_by from public.shop_refunds where order_id = (select a from ids)), 'f6666666-6666-6666-6666-666666666666'::uuid, 'the refund records who did it');
select is((select count(*)::int from public.shop_receipts where order_id = (select a from ids) and kind = 'refund'), 1, 'a refund email goes to the buyer');
select ok((select subject from public.shop_receipts where order_id = (select a from ids) and kind = 'refund') ~ '^Refund for your St Pats order SP-\d+$', '... with a clear subject');
select ok((select html from public.shop_receipts where order_id = (select a from ids) and kind = 'refund') like '%£45.00%Bob%' or (select html from public.shop_receipts where order_id = (select a from ids) and kind = 'refund') like '%Bob%£45.00%', '... naming the ticket and the amount');
select ok((select html from public.shop_receipts where order_id = (select a from ids) and kind = 'refund') like '%card ending 4242%5–10 working days%', '... the card and how long it takes');
select ok((select html from public.shop_receipts where order_id = (select a from ids) and kind = 'refund') like '%still confirmed%', '... and that the rest is still confirmed');
select ok((select text_body from public.shop_receipts where order_id = (select a from ids) and kind = 'refund') like '%Refunded: £45.00%', 'the refund email has a plain-text copy too');

-- 5. Refund one jersey of two, then the rest -----------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "f6666666-6666-6666-6666-666666666666", "role": "authenticated"}';
select is((public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select kit from ids), 'quantity', 1))) ->> 'amount_pence')::int, 3000, 'one jersey of two: £30');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select bob from ids), 'quantity', 1))) $$, 'P0001', 'Already refunded: PgTAP Gala (Adult) – Bob', 'a ticket cannot be refunded twice');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select kit from ids), 'quantity', 2))) $$, 'P0001', 'Only 1 left to refund: PgTAP Jersey (Medium)', 'only the jersey left can be refunded');
-- Whole order now refunds what is left (Ann, Cat, one jersey) and the postage.
select lives_ok($$ select public.admin_refund_order((select a from ids)) $$, 'Refund whole order refunds what is left');
reset role;
select is((select refunded_pence from public.shop_orders where id = (select a from ids)), 19850, 'all of the 19 850 is back, never more');
select is((select array_agg(postage_pence order by amount_pence) from public.shop_refunds where order_id = (select a from ids)), array[0, 0, 350], 'only the last refund includes the postage (refunds: £30, £45, then £123.50 with postage)');
select is((select sum(amount_pence)::int from public.shop_refunds where order_id = (select a from ids)), 19850, 'the refunds add up to what was paid');
select is((select status from public.shop_orders where id = (select a from ids)), 'refunded', 'nothing left: the order is Refunded');
select is((select stock from public.shop_variants where id = 'd3000000-0000-0000-0000-000000000002'), 10, 'both jerseys are back in stock');
select is((select stock from public.shop_variants where id = 'd3000000-0000-0000-0000-000000000001'), 9, 'Ann and Cat''s places are back too');
select is((select count(*)::int from public.shop_receipts where order_id = (select a from ids) and kind = 'refund' and html like '%Postage%nothing left on this order%'), 1, 'the last refund email (only) says the postage and that nothing is left');
set local role authenticated;
set local request.jwt.claims = '{"sub": "f6666666-6666-6666-6666-666666666666", "role": "authenticated"}';
select throws_ok($$ select public.admin_refund_order((select a from ids)) $$, 'P0001', 'This order was already refunded.', 'a refunded order cannot be refunded again');
select throws_ok($$ select public.admin_refund_items((select a from ids), jsonb_build_array(jsonb_build_object('item_id', (select ann from ids), 'quantity', 1))) $$, 'P0001', 'This order was already refunded.', '... not even a line of it');

-- 6. A single-ticket order refunded through Refund selected finishes the order -------------------------
select is((public.admin_refund_items((select b from ids), jsonb_build_array(jsonb_build_object('item_id', (select dan from ids), 'quantity', 1))) ->> 'fully_refunded')::boolean, true, 'refunding the only ticket finishes the order');
-- 7. A deleted option can still be refunded (nothing to put back) --------------------------------------
reset role;
delete from public.shop_variants where id = 'd3000000-0000-0000-0000-000000000003';
set local role authenticated;
set local request.jwt.claims = '{"sub": "f6666666-6666-6666-6666-666666666666", "role": "authenticated"}';
select lives_ok($$ select public.admin_refund_order((select c from ids)) $$, 'an order for an option since deleted can still be refunded');
-- 8. Resend after a part refund shows what was refunded --------------------------------------------------
reset role;
select ok(public.shop_receipt_html((select a from ids)) like '%refunded%Refunded%£198.50%', 'the receipt shows refunded lines and the amount refunded');

select * from finish();
rollback;
