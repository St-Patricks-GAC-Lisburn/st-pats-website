-- Refunds: the remaining equivalence classes and boundaries (docs/plans/club-shop.md "Refunds").
-- shop_refunds.test.sql covers the main paths; this file covers the edges found by listing every
-- input class: request shapes, quantity bounds, several lines at once, the last unit with postage,
-- orders already packed or posted, prices changed after the sale, unlimited stock, odd names in
-- emails, and the database rules that stop over-refunding whatever calls it. Run with `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, email, aud, role, raw_user_meta_data, email_confirmed_at) values
  ('f8888888-8888-8888-8888-888888888888', 'pgtap.edge.admin@example.invalid', 'authenticated', 'authenticated', '{}', now());
insert into public.club_admins (user_id) values ('f8888888-8888-8888-8888-888888888888');
insert into public.shop_products (id, slug, name, kind, price_pence, asks_attendee_name) values
  ('c4000000-0000-0000-0000-000000000001', 'pgtap-edge-gala', 'PgTAP Edge Gala', 'ticket', 4500, true),
  ('c4000000-0000-0000-0000-000000000002', 'pgtap-edge-kit', 'PgTAP Edge Jersey', 'item', 3000, false);
insert into public.shop_variants (id, product_id, label, stock) values
  ('d4000000-0000-0000-0000-000000000001', 'c4000000-0000-0000-0000-000000000001', 'Adult', 50),
  ('d4000000-0000-0000-0000-000000000002', 'c4000000-0000-0000-0000-000000000002', 'Medium', 50),
  ('d4000000-0000-0000-0000-000000000003', 'c4000000-0000-0000-0000-000000000002', 'Large', null);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
-- E: 2 tickets (one with a name full of HTML) + 3 Medium jerseys, posted: 2 × 4500 + 3 × 3000 + 350 = 18 350.
select public.place_order(
  '[{"variant_id": "d4000000-0000-0000-0000-000000000001", "quantity": 2, "tickets": [{"attendee_name": "<b>Bold</b> & \"Q\""}, {"attendee_name": "Plain Pat"}]},
    {"variant_id": "d4000000-0000-0000-0000-000000000002", "quantity": 3}]',
  '{"full_name": "Edge <i>Buyer</i>", "email": "pgtap.edge.e@example.invalid"}', 'post', '4242424242424242');
-- F: one ticket and one jersey, posted (for the last unit with postage): 4500 + 3000 + 350 = 7850.
select public.place_order(
  '[{"variant_id": "d4000000-0000-0000-0000-000000000001", "quantity": 1, "tickets": [{"attendee_name": "Fay"}]},
    {"variant_id": "d4000000-0000-0000-0000-000000000002", "quantity": 1}]',
  '{"full_name": "Fay Buyer", "email": "pgtap.edge.f@example.invalid"}', 'post', '4242424242424242');
-- G: 2 Large jerseys (no stock limit), collected: 6000.
select public.place_order('[{"variant_id": "d4000000-0000-0000-0000-000000000003", "quantity": 2}]',
  '{"full_name": "Gus Buyer", "email": "pgtap.edge.g@example.invalid"}', 'collect', '4242424242424242');
reset role;

create temp table ids as
select
  (select id from public.shop_orders where email = 'pgtap.edge.e@example.invalid') as e,
  (select id from public.shop_orders where email = 'pgtap.edge.f@example.invalid') as f,
  (select id from public.shop_orders where email = 'pgtap.edge.g@example.invalid') as g,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.edge.e@example.invalid' and i.attendee_name like '<b>%') as bold,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.edge.e@example.invalid' and i.attendee_name = 'Plain Pat') as pat,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.edge.e@example.invalid' and i.kind = 'item') as ekit,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.edge.f@example.invalid' and i.kind = 'ticket') as fticket,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.edge.f@example.invalid' and i.kind = 'item') as fkit,
  (select i.id from public.shop_order_items i join public.shop_orders o on o.id = i.order_id where o.email = 'pgtap.edge.g@example.invalid') as gkit;
grant select on ids to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub": "f8888888-8888-8888-8888-888888888888", "role": "authenticated"}';

-- 1. Request shapes (invalid classes) ---------------------------------------------------------------------
select throws_ok($$ select public.admin_refund_items((select e from ids), '{"item_id": "x", "quantity": 1}') $$, 'P0001', 'Choose what to refund.', 'an object instead of a list is refused');
select throws_ok($$ select public.admin_refund_items((select e from ids), '"everything"') $$, 'P0001', 'Choose what to refund.', 'text instead of a list is refused');
select throws_ok($$ select public.admin_refund_items((select e from ids), jsonb_build_array(jsonb_build_object('item_id', (select pat from ids)))) $$, 'P0001', 'Choose how many to refund (1 or more of each).', 'a missing quantity is refused');
select throws_ok($$ select public.admin_refund_items((select e from ids), jsonb_build_array(jsonb_build_object('item_id', (select pat from ids), 'quantity', '1'))) $$, 'P0001', 'Choose how many to refund (1 or more of each).', 'a quantity sent as text is refused (numbers only)');
select throws_ok($$ select public.admin_refund_items((select e from ids), jsonb_build_array(jsonb_build_object('quantity', 1))) $$, 'P0001', 'That item is not in this order.', 'a missing item is refused');
select throws_ok($$ select public.admin_refund_items((select e from ids), '[{"item_id": "00000000-0000-4000-8000-000000000000", "quantity": 1}]') $$, 'P0001', 'That item is not in this order.', 'a well-formed but unknown item is refused');

-- 2. Quantity boundaries --------------------------------------------------------------------------------------
select throws_ok($$ select public.admin_refund_items((select e from ids), jsonb_build_array(jsonb_build_object('item_id', (select ekit from ids), 'quantity', 100001))) $$, 'P0001', 'Choose how many to refund (1 or more of each).', 'an absurd quantity is refused before anything else');
select throws_ok($$ select public.admin_refund_items((select e from ids), jsonb_build_array(jsonb_build_object('item_id', (select ekit from ids), 'quantity', 4))) $$, 'P0001', 'Only 3 left to refund: PgTAP Edge Jersey (Medium)', 'left + 1 is refused');
-- Duplicates within the limit count together: 1 + 1 of the 3 jerseys.
select is((public.admin_refund_items((select e from ids), jsonb_build_array(jsonb_build_object('item_id', (select ekit from ids), 'quantity', 1), jsonb_build_object('item_id', (select ekit from ids), 'quantity', 1))) ->> 'amount_pence')::int, 6000, 'the same line twice within the limit refunds both (2 × £30)');
select is((select refunded_quantity from public.shop_order_items where id = (select ekit from ids)), 2, '... recorded once as 2');

-- 3. Several lines at once: one refund, one email --------------------------------------------------------------
select is(public.admin_refund_items((select e from ids), jsonb_build_array(jsonb_build_object('item_id', (select pat from ids), 'quantity', 1), jsonb_build_object('item_id', (select ekit from ids), 'quantity', 1))) - 'refund_id',
  '{"amount_pence": 7500, "postage_pence": 0, "fully_refunded": false}'::jsonb, 'a ticket and the last jersey together: £75, one refund (exactly what was left of the jerseys)');
reset role;
select is((select count(*)::int from public.shop_refunds where order_id = (select e from ids)), 2, 'two refunds recorded for E so far');
select is((select jsonb_array_length(items) from public.shop_refunds where order_id = (select e from ids) and amount_pence = 7500), 2, '... the second lists both lines');
select is((select count(*)::int from public.shop_receipts where order_id = (select e from ids) and kind = 'refund'), 2, '... and one email per refund');

-- 4. Names with HTML: escaped in the formatted copy, as typed in the plain-text copy -----------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "f8888888-8888-8888-8888-888888888888", "role": "authenticated"}';
select lives_ok($$ select public.admin_refund_items((select e from ids), jsonb_build_array(jsonb_build_object('item_id', (select bold from ids), 'quantity', 1))) $$, 'the last ticket of E (with postage) is refunded');
reset role;
select ok((select html from public.shop_receipts where order_id = (select e from ids) and kind = 'refund' and html like '%Bold%') like '%&lt;b&gt;Bold&lt;/b&gt; &amp; &quot;Q&quot;%', 'a ticket name with HTML is escaped in the refund email');
select ok((select html from public.shop_receipts where order_id = (select e from ids) and kind = 'refund' and html like '%Bold%') like '%Hello Edge &lt;i&gt;Buyer&lt;/i&gt;%', '... and so is the buyer''s name');
select ok((select html from public.shop_receipts where order_id = (select e from ids) and kind = 'refund' and html like '%Bold%') not like '%<b>Bold%', '... nothing runs as HTML');
select ok((select text_body from public.shop_receipts where order_id = (select e from ids) and kind = 'refund' and text_body like '%Bold%') like '%<b>Bold</b> & "Q"%', 'the plain-text copy shows the name as typed');

-- 5. The last unit through a part refund brings the postage, and finishes the order -----------------------------
select is((select refunded_pence from public.shop_orders where id = (select e from ids)), 18350, 'E: everything back, postage included, after part refunds only');
select is((select status from public.shop_orders where id = (select e from ids)), 'refunded', '... and E is Refunded');

-- 6. An order already packed or posted can still be part refunded (a return); it keeps its status ---------------
update public.shop_orders set status = 'fulfilled' where id = (select f from ids);
set local role authenticated;
set local request.jwt.claims = '{"sub": "f8888888-8888-8888-8888-888888888888", "role": "authenticated"}';
select is((public.admin_refund_items((select f from ids), jsonb_build_array(jsonb_build_object('item_id', (select fkit from ids), 'quantity', 1))) ->> 'amount_pence')::int, 3000, 'a posted jersey returned: £30, no postage');
reset role;
select is((select status from public.shop_orders where id = (select f from ids)), 'fulfilled', '... the order stays Done');

-- 7. A price changed after the sale: the refund is the price paid ------------------------------------------------
update public.shop_products set price_pence = 9900 where id = 'c4000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub": "f8888888-8888-8888-8888-888888888888", "role": "authenticated"}';
select is(public.admin_refund_items((select f from ids), jsonb_build_array(jsonb_build_object('item_id', (select fticket from ids), 'quantity', 1))) - 'refund_id',
  '{"amount_pence": 4850, "postage_pence": 350, "fully_refunded": true}'::jsonb, 'the last ticket: the £45 paid (not today''s £99) and the postage');
reset role;
select is((select status from public.shop_orders where id = (select f from ids)), 'refunded', '... and a posted order with nothing left is Refunded');

-- 8. Unlimited stock stays unlimited ---------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "f8888888-8888-8888-8888-888888888888", "role": "authenticated"}';
select lives_ok($$ select public.admin_refund_items((select g from ids), jsonb_build_array(jsonb_build_object('item_id', (select gkit from ids), 'quantity', 1))) $$, 'one of two unlimited jerseys refunded');
reset role;
select is((select stock from public.shop_variants where id = 'd4000000-0000-0000-0000-000000000003'), null, 'no stock limit stays no stock limit');

-- 9. The database rules hold whatever calls them -----------------------------------------------------------------------
select throws_ok($$ update public.shop_orders set refunded_pence = total_pence + 1 where id = (select g from ids) $$, '23514', null, 'an order can never show more refunded than was paid');
select throws_ok($$ update public.shop_order_items set refunded_quantity = quantity + 1 where id = (select gkit from ids) $$, '23514', null, 'a line can never show more refunded than was bought');
select throws_ok($$ insert into public.shop_refunds (order_id, amount_pence) values ((select g from ids), 0) $$, '23514', null, 'a refund of £0 cannot be recorded');

select * from finish();
rollback;
