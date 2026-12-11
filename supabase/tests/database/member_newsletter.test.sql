-- Member login: the newsletter choice on each account. Run with `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email, aud, role, raw_user_meta_data)
values
  ('a1111111-1111-1111-1111-111111111111', 'pgtap.news.one@example.invalid', 'authenticated', 'authenticated', '{}'),
  ('a2222222-2222-2222-2222-222222222222', 'pgtap.news.two@example.invalid', 'authenticated', 'authenticated', '{}'),
  ('a4444444-4444-4444-4444-444444444444', 'pgtap.news.admin@example.invalid', 'authenticated', 'authenticated', '{}');
insert into public.club_admins (user_id) values ('a4444444-4444-4444-4444-444444444444');
update public.profiles set full_name = 'News One' where id = 'a1111111-1111-1111-1111-111111111111';

select has_column('public', 'profiles', 'newsletter_opt_in', 'profiles have a newsletter choice');
select is(
  (select newsletter_opt_in from public.profiles where id = 'a1111111-1111-1111-1111-111111111111'),
  false,
  'a new account is not subscribed'
);

-- A member turns it on, and off again
set local role authenticated;
set local request.jwt.claims = '{"sub": "a1111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select lives_ok($$ update public.profiles set newsletter_opt_in = true where id = auth.uid() $$, 'a member can subscribe');
select isnt((select newsletter_changed_at from public.profiles), null, '... and when is recorded');
select throws_ok($$ update public.profiles set newsletter_changed_at = now() - interval '1 year' $$, '42501', null, 'a member cannot change when they subscribed');
select throws_ok($$ select * from public.newsletter_subscribers() $$, '42501', null, 'a member cannot see the subscriber list');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "a2222222-2222-2222-2222-222222222222", "role": "authenticated"}';
update public.profiles set newsletter_opt_in = true where id = auth.uid();
update public.profiles set newsletter_opt_in = false where id = auth.uid();
select is((select newsletter_opt_in from public.profiles), false, 'a member can unsubscribe');
update public.profiles set newsletter_opt_in = true where id = 'a1111111-1111-1111-1111-111111111111';
reset role;

-- The admin's list for GoDaddy Email Marketing
set local role authenticated;
set local request.jwt.claims = '{"sub": "a4444444-4444-4444-4444-444444444444", "role": "authenticated"}';
select is(
  (select count(*)::int from public.newsletter_subscribers() where email like 'pgtap.news.%@example.invalid'),
  1,
  'the admin list has only subscribed members'
);
select is(
  (select full_name from public.newsletter_subscribers() where email = 'pgtap.news.one@example.invalid'),
  'News One',
  '... with their name and email'
);
select is(
  (select count(*)::int from public.newsletter_subscribers() where email = 'pgtap.news.one@example.invalid'),
  1,
  '... once each, however often they tick the box'
);
reset role;

set local role anon;
select throws_ok($$ select * from public.newsletter_subscribers() $$, '42501', null, 'signed out: no subscriber list');
reset role;

select * from finish();
rollback;
