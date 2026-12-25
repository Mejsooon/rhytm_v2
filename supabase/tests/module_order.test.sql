begin;
select plan(5);

insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000121a1', 'order-a@test.pl', '{}'), ('00000000-0000-0000-0000-0000000121b1', 'order-b@test.pl', '{}');
select is((select p.module_order from public.profiles as p where p.user_id = '00000000-0000-0000-0000-0000000121a1'), '{}'::text[], 'no own order at first');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000121a1","role":"authenticated"}', true);
update public.profiles set module_order = array['nauka', 'sport', 'pieniadze'] where user_id = '00000000-0000-0000-0000-0000000121a1';
select is((select p.module_order from public.profiles as p where p.user_id = '00000000-0000-0000-0000-0000000121a1'), array['nauka', 'sport', 'pieniadze'], 'the order is kept as saved');
select throws_ok(
  $$update public.profiles set module_order = array['hasla'] where user_id = '00000000-0000-0000-0000-0000000121a1'$$, '23514', null, 'only modules with a tile');
select throws_ok(
  $$update public.profiles set module_order = array['nauka', 'nauka', 'nauka', 'nauka', 'nauka', 'nauka', 'nauka'] where user_id = '00000000-0000-0000-0000-0000000121a1'$$, '23514', null, 'at most six');

update public.profiles set module_order = array['nauka'] where user_id = '00000000-0000-0000-0000-0000000121b1';
reset role;
select is((select p.module_order from public.profiles as p where p.user_id = '00000000-0000-0000-0000-0000000121b1'), '{}'::text[], 'nobody changes the order of another account');

select * from finish();
rollback;
