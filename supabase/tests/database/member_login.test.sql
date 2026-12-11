-- Member login: the database rules (docs/plans/member-login.md). Run with `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Two members and an admin, made the way Supabase makes a login.
insert into auth.users (id, email, aud, role, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', 'pgtap.member.one@example.invalid', 'authenticated', 'authenticated', '{}'),
  ('22222222-2222-2222-2222-222222222222', 'pgtap.member.two@example.invalid', 'authenticated', 'authenticated', '{}'),
  ('44444444-4444-4444-4444-444444444444', 'pgtap.admin.four@example.invalid', 'authenticated', 'authenticated', '{}');
insert into public.club_admins (user_id) values ('44444444-4444-4444-4444-444444444444');

-- Structure
select has_table('public', 'profiles', 'profiles table exists');
select has_table('public', 'club_admins', 'club_admins table exists');
select ok((select relrowsecurity from pg_class where oid = 'public.profiles'::regclass), 'profiles has row-level security on');
select ok((select relrowsecurity from pg_class where oid = 'public.club_admins'::regclass), 'club_admins has row-level security on');

-- A profile is made for every new login
select is(
  (select count(*)::int from public.profiles where id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', '44444444-4444-4444-4444-444444444444')),
  3,
  'a profile is made for each login'
);
select is(
  (select full_name from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  null,
  'a new profile has no name until the member gives one'
);

-- Signed out: nothing
set local role anon;
select is((select count(*)::int from public.profiles), 0, 'signed out: no profiles visible');
select throws_ok($$ update public.profiles set full_name = 'X' $$, '42501', null, 'signed out: cannot change profiles');
reset role;

-- Member one
set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is((select count(*)::int from public.profiles), 1, 'a member sees only their own profile');
select is((select id from public.profiles), '11111111-1111-1111-1111-111111111111'::uuid, '... and it is theirs');
select lives_ok(
  $$ update public.profiles set full_name = 'Member One', adult_confirmed_at = now() where id = auth.uid() $$,
  'a member can set their name and confirm they are 18 or over'
);
select is((select full_name from public.profiles), 'Member One', '... and it is saved');
update public.profiles set full_name = 'Hacked' where id = '22222222-2222-2222-2222-222222222222';
select throws_ok($$ update public.profiles set id = gen_random_uuid() $$, '42501', null, 'a member cannot change their profile id');
select throws_ok($$ update public.profiles set created_at = now() - interval '1 year' $$, '42501', null, 'a member cannot change when the profile was made');
select throws_ok($$ insert into public.profiles (id) values (gen_random_uuid()) $$, '42501', null, 'a member cannot add profiles');
select throws_ok($$ update public.profiles set full_name = '' $$, '23514', null, 'a name cannot be empty');
select throws_ok($$ update public.profiles set full_name = repeat('x', 81) $$, '23514', null, 'a name is at most 80 characters');
select is((select count(*)::int from public.club_admins), 0, 'a member cannot see the admin list');
select throws_ok($$ insert into public.club_admins (user_id) values (auth.uid()) $$, '42501', null, 'a member cannot make themselves an admin');
select is(public.is_club_admin(), false, 'a member is not an admin');
reset role;

select is(
  (select full_name from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  null,
  'a member cannot change someone else''s profile'
);

-- Admin
set local role authenticated;
set local request.jwt.claims = '{"sub": "44444444-4444-4444-4444-444444444444", "role": "authenticated"}';
select is(public.is_club_admin(), true, 'an admin is recognised');
reset role;

-- Deleting your own account removes the login and the profile, and nobody else's
set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select public.delete_my_account();
reset role;
select is((select count(*)::int from auth.users where id = '11111111-1111-1111-1111-111111111111'), 0, 'delete my account removes the login');
select is(
  (select count(*)::int from public.profiles where id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')),
  1,
  '... and the profile, but not anyone else''s'
);

select * from finish();
rollback;
