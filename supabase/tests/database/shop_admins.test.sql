-- Shop admins and product pictures (docs/plans/club-shop.md). Run with `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email, aud, role, raw_user_meta_data, email_confirmed_at) values
  ('e4444444-4444-4444-4444-444444444444', 'pgtap.first.admin@example.invalid', 'authenticated', 'authenticated', '{}', now()),
  ('e1111111-1111-1111-1111-111111111111', 'pgtap.helper@example.invalid', 'authenticated', 'authenticated', '{}', now()),
  ('e3333333-3333-3333-3333-333333333333', 'pgtap.guest.copy@example.invalid', 'authenticated', 'authenticated', '{}', null);
-- Only this test's admins (other local admins are removed for the test and come back at rollback).
delete from public.club_admins;
insert into public.club_admins (user_id) values ('e4444444-4444-4444-4444-444444444444');
update public.profiles set full_name = 'Helper Member' where id = 'e1111111-1111-1111-1111-111111111111';

-- A member can't manage admins
set local role authenticated;
set local request.jwt.claims = '{"sub": "e1111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select throws_ok($$ select public.admin_add_admin('pgtap.helper@example.invalid') $$, '42501', null, 'a member cannot make anyone an admin');
select throws_ok($$ select * from public.admin_list_admins() $$, '42501', null, 'a member cannot see the admin list');
reset role;

-- An admin adds and removes admins by email
set local role authenticated;
set local request.jwt.claims = '{"sub": "e4444444-4444-4444-4444-444444444444", "role": "authenticated"}';
select throws_ok($$ select public.admin_add_admin('nobody@example.invalid') $$, 'P0001', 'No account with that email. Ask them to sign up on the website first.', 'only existing accounts can be made admins');
select lives_ok($$ select public.admin_add_admin(' PgTAP.Helper@Example.Invalid ') $$, 'an admin makes a member an admin, by email');
select lives_ok($$ select public.admin_add_admin('pgtap.helper@example.invalid') $$, '... twice does no harm');
select is((select count(*)::int from public.admin_list_admins() where email like 'pgtap.%'), 2, 'the admin list shows both');
select is((select full_name from public.admin_list_admins() where email = 'pgtap.helper@example.invalid'), 'Helper Member', '... with names');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "e1111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is(public.is_club_admin(), true, 'the new admin is an admin');
select lives_ok($$ select public.admin_remove_admin('e4444444-4444-4444-4444-444444444444') $$, 'an admin can remove another admin');
select throws_ok($$ select public.admin_remove_admin('e1111111-1111-1111-1111-111111111111') $$, 'P0001', 'There must always be at least one admin.', 'the last admin cannot be removed');
reset role;

-- Product pictures: anyone can see them, only admins upload
select is((select public from storage.buckets where id = 'shop-images'), true, 'product pictures are public');
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('shop-images', 'sneaky.png') $$, '42501', null, 'shoppers cannot upload pictures');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "e1111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select lives_ok($$ insert into storage.objects (bucket_id, name, owner_id) values ('shop-images', 'pgtap/jersey.png', 'e1111111-1111-1111-1111-111111111111') $$, 'an admin can upload a picture');
reset role;

-- An unconfirmed email never picks up guest orders made with it
insert into public.shop_orders (email, full_name, delivery, total_pence) values ('pgtap.guest.copy@example.invalid', 'Real Owner', 'collect', 100);
set local role authenticated;
set local request.jwt.claims = '{"sub": "e3333333-3333-3333-3333-333333333333", "role": "authenticated"}';
select is((select count(*)::int from public.shop_orders), 0, 'an account with an unconfirmed email cannot see guest orders with that email');
reset role;

select * from finish();
rollback;
