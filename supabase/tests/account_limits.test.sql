begin;
select plan(16);

-- Privileges: only the server with the secret key counts attempts
select ok(not has_function_privilege('anon', 'public.take_auth_attempt(text, int, interval)', 'execute'), 'anon cannot count attempts');
select ok(not has_function_privilege('authenticated', 'public.take_auth_attempt(text, int, interval)', 'execute'), 'a signed-in user cannot count attempts');
select ok(has_function_privilege('service_role', 'public.take_auth_attempt(text, int, interval)', 'execute'), 'the server can count attempts');
select ok(not has_table_privilege('anon', 'public.auth_attempts', 'select'), 'anon cannot read attempts');
select ok(not has_table_privilege('authenticated', 'public.auth_attempts', 'select'), 'a signed-in user cannot read attempts');

insert into public.auth_attempts (key, attempted_at)
values ('a', now() - interval '10 minutes'), ('old', now() - interval '2 days');

set local role service_role;
select ok(public.take_auth_attempt('a', 2, interval '5 minutes'), 'first attempt; one from before the window does not count');
select ok(public.take_auth_attempt('a', 2, interval '5 minutes'), 'second attempt');
select ok(not public.take_auth_attempt('a', 2, interval '5 minutes'), 'third attempt is refused');
select ok(public.take_auth_attempt('b', 2, interval '5 minutes'), 'another key has its own limit');
select throws_ok($$select public.take_auth_attempt('a', 2, interval '2 days')$$, 'window_too_long');
reset role;

select is((select count(*) from public.auth_attempts where key = 'old'), 0::bigint, 'attempts older than a day are removed');
select is((select count(*) from public.auth_attempts where key = 'a'), 3::bigint, 'a refused attempt is not stored');

-- A: password and Google, B: Google only, C: password and Google with the new address already
insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-0000000114a1', 'old-a@test.pl', 'hash', '{}'),
  ('00000000-0000-0000-0000-0000000114b1', 'old-b@test.pl', null, '{}'),
  ('00000000-0000-0000-0000-0000000114c1', 'old-c@test.pl', 'hash', '{}');
insert into auth.identities (provider_id, user_id, provider, identity_data)
values
  ('00000000-0000-0000-0000-0000000114a1', '00000000-0000-0000-0000-0000000114a1', 'email', '{"email":"old-a@test.pl"}'),
  ('google-a', '00000000-0000-0000-0000-0000000114a1', 'google', '{"email":"old-a@test.pl"}'),
  ('google-b', '00000000-0000-0000-0000-0000000114b1', 'google', '{"email":"old-b@test.pl"}'),
  ('google-c', '00000000-0000-0000-0000-0000000114c1', 'google', '{"email":"New-C@test.pl"}');

update auth.users set email = 'old-a@test.pl' where id = '00000000-0000-0000-0000-0000000114a1';
select is((select count(*) from auth.identities where user_id = '00000000-0000-0000-0000-0000000114a1'), 2::bigint, 'the same address changes nothing');

-- As the role of Supabase Auth, which makes the change in real life
set local role supabase_auth_admin;
update auth.users set email = replace(email, 'old-', 'new-') where id::text like '00000000-0000-0000-0000-0000000114__';
reset role;

select results_eq(
  $$select provider::text from auth.identities where user_id = '00000000-0000-0000-0000-0000000114a1'$$,
  array['email'],
  'Google of the old address is removed, the password sign-in stays'
);
select is((select count(*) from auth.identities where provider_id = 'google-b'), 1::bigint, 'an account without a password keeps Google');
select is((select count(*) from auth.identities where provider_id = 'google-c'), 1::bigint, 'Google with the new address stays');

select * from finish();
rollback;
